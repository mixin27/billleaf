import { InjectQueue } from "@nestjs/bullmq"
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common"
import {
  type InboxPage,
  type InboxQuery,
  type NotificationSettings,
  PUSH_TYPES,
  type PushType,
  pushTypeEnabled,
  pushTypeInfo,
  type RegisterPushDeviceInput,
} from "@workspace/contracts"
import { clients, organization } from "@workspace/db"
import type { Queue } from "bullmq"
import { and, eq } from "drizzle-orm"

import { RequestContext } from "../../common/context/request-context.js"
import { InjectDb, type Database } from "../../core/database/database.module.js"
import { QUEUES } from "../../core/queue/queue.module.js"
import { RealtimeService } from "../realtime/realtime.service.js"
import { NotificationsRepository } from "./notifications.repository.js"
import {
  isPushEvent,
  permissionFor,
  type ProofEvent,
  pushContent,
} from "./push-messages.js"

/** Why a push went out, as the delivery log records it. */
export type PushSource = "activity" | "silent" | "test" | "announcement"

/** What the worker sends: one message per token. */
export interface PushJob {
  type: PushType
  title: string
  body: string
  data: {
    type: PushType
    path: string | null
    /** Null for messages from Billleaf itself (ADR-0031). */
    workspace: { id: string; slug: string; name: string } | null
  }
  tokens: string[]
  /** For the delivery log (ADR-0031); a business event when absent. */
  source?: PushSource
  broadcastId?: string
  /** Each token's inbox row, sent as `data.notificationId` (read on tap). */
  notificationIds?: Record<string, string>
}

/** The inbox keeps this long. */
export const INBOX_DAYS = 90

/** `<createdAt ISO>_<id>`, the last row of the previous page. */
function decodeCursor(cursor: string | undefined) {
  if (!cursor) return undefined
  const [at, id] = cursor.split("_")
  const createdAt = new Date(at ?? "")
  if (!id || Number.isNaN(createdAt.getTime()) || !/^[0-9a-f-]{36}$/i.test(id))
    throw new BadRequestException("Invalid cursor")
  return { createdAt, id }
}

export const PUSH_JOB_OPTS = {
  attempts: 3,
  backoff: { type: "exponential" as const, delay: 30_000 },
}

/**
 * Push notifications: devices and per-user choices, and `notify`, which
 * turns a domain event into one queued push for the members who should
 * see it (ADR-0018).
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name)

  constructor(
    @InjectDb() private readonly db: Database,
    private readonly ctx: RequestContext,
    private readonly repo: NotificationsRepository,
    private readonly realtime: RealtimeService,
    @InjectQueue(QUEUES.push) private readonly queue: Queue
  ) {}

  registerDevice(userId: string, input: RegisterPushDeviceInput) {
    return this.repo.upsertDevice(userId, input)
  }

  removeDevice(userId: string, token: string) {
    return this.repo.deleteDevice(userId, token)
  }

  async settings(userId: string): Promise<NotificationSettings> {
    const rows = await this.repo.settings(userId)
    const saved = new Map(rows.map((r) => [r.type, r.enabled]))
    return {
      items: PUSH_TYPES.filter(
        (t) => pushTypeInfo(t.type)?.switchable !== false
      ).map((t) => ({
        type: t.type,
        label: t.label,
        description: pushTypeInfo(t.type)?.description ?? null,
        enabled: pushTypeEnabled(t.type, saved.get(t.type)),
      })),
    }
  }

  async setSetting(userId: string, type: PushType, enabled: boolean) {
    if (pushTypeInfo(type)?.switchable === false)
      throw new BadRequestException("This kind of notification is always on")
    await this.repo.setSetting(userId, type, enabled)
    return this.settings(userId)
  }

  // ── Inbox (ADR-0031) ─────────────────────────────────

  async inbox(userId: string, q: InboxQuery): Promise<InboxPage> {
    const limit = Number(q.limit ?? 20)
    const [rows, unread] = await Promise.all([
      this.repo.inbox(userId, {
        before: decodeCursor(q.cursor),
        unread: q.unread as boolean | undefined,
        limit: limit + 1,
      }),
      this.repo.unreadCount(userId),
    ])
    const page = rows.slice(0, limit)
    const last = page.at(-1)
    return {
      items: page.map(({ n, ws }) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        body: n.body,
        path: n.path,
        workspace: n.workspaceId && ws?.id ? ws : null,
        createdAt: n.createdAt.toISOString(),
        readAt: n.readAt?.toISOString() ?? null,
      })),
      nextCursor:
        rows.length > limit && last
          ? `${last.n.createdAt.toISOString()}_${last.n.id}`
          : null,
      unread,
    }
  }

  async unread(userId: string) {
    return { unread: await this.repo.unreadCount(userId) }
  }

  async markRead(userId: string, id: string) {
    if (!(await this.repo.markRead(userId, id)))
      throw new NotFoundException("Notification not found")
    await this.announceUnread([userId])
    return this.unread(userId)
  }

  async markAllRead(userId: string) {
    await this.repo.markAllRead(userId)
    await this.announceUnread([userId])
    return this.unread(userId)
  }

  /** Tells each user's open apps their new unread count. Never throws. */
  private async announceUnread(userIds: string[]) {
    try {
      const counts = await this.repo.unreadCounts(userIds)
      await Promise.all(
        userIds.map((u) =>
          this.realtime.publish(u, {
            type: "notifications",
            unread: counts.get(u) ?? 0,
          })
        )
      )
    } catch (err) {
      this.logger.warn({ err }, "Couldn't announce unread notifications")
    }
  }

  /**
   * Write `event` into the inbox of the members who can see it (or, for
   * your own week, yours alone), except the one who did it (portal actions
   * have no member, so everyone is told), then queue a push to their
   * phones. Call after the change is committed. Never throws.
   */
  async notify(event: string, object: unknown): Promise<void> {
    if (!isPushEvent(event)) return
    try {
      const workspaceId = this.ctx.workspaceId
      let subject = object
      if (event === "payment_proof.submitted") {
        // The portal's event has the client id, not the name.
        const p = object as ProofEvent & { clientId?: string }
        if (p.clientId && !p.clientName) {
          const [c] = await this.db
            .select({ name: clients.name })
            .from(clients)
            .where(
              and(
                eq(clients.workspaceId, workspaceId),
                eq(clients.id, p.clientId)
              )
            )
          subject = { ...p, clientName: c?.name ?? null }
        }
      }
      const content = pushContent(event, subject)
      if (!content) return
      const users = await this.repo.audience({
        workspaceId,
        permission: permissionFor(content.type),
        type: content.type,
        excludeUserId: this.ctx.optionalUserId,
        memberId: content.memberId,
      })
      if (!users.length) return
      const [ws] = await this.db
        .select({
          id: organization.id,
          slug: organization.slug,
          name: organization.name,
        })
        .from(organization)
        .where(eq(organization.id, workspaceId))
      if (!ws) return
      const rows = await this.repo.insertNotifications(
        users.map((userId) => ({
          userId,
          workspaceId,
          type: content.type,
          title: content.title,
          body: content.body,
          path: content.path,
        }))
      )
      await this.announceUnread(users)
      const rowFor = new Map(rows.map((r) => [r.userId, r.id]))
      const devices = await this.repo.tokensFor(users)
      if (!devices.length) return
      const job: PushJob = {
        type: content.type,
        title: content.title,
        body: content.body,
        data: { type: content.type, path: content.path, workspace: ws },
        tokens: [...new Set(devices.map((d) => d.token))],
        notificationIds: Object.fromEntries(
          devices.flatMap((d) => {
            const id = rowFor.get(d.userId)
            return id ? [[d.token, id]] : []
          })
        ),
      }
      await this.queue.add("send", job, PUSH_JOB_OPTS)
    } catch (err) {
      this.logger.error({ err, event }, "Couldn't queue a push notification")
    }
  }
}
