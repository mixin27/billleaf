import { Logger } from "@nestjs/common"
import type { BroadcastAudience } from "@workspace/contracts"
import { broadcastEmail, type EmailMessage } from "@workspace/emails"
import type { RealtimeEvent } from "@workspace/contracts"
import {
  type Database,
  broadcastRecipients,
  broadcasts,
  notifications,
  pushDevices,
  user,
} from "@workspace/db"
import type { Queue } from "bullmq"
import { and, count, eq, inArray, isNull, notExists, sql } from "drizzle-orm"

import type { Env } from "../../core/config/env.js"
import type { SendMail } from "../../mail/transport.js"
import {
  PUSH_JOB_OPTS,
  type PushJob,
} from "../../modules/notifications/notifications.service.js"
import { resolveAudience } from "./broadcast-audience.js"
import { unsubscribeToken } from "./unsubscribe-token.js"

type BroadcastRow = typeof broadcasts.$inferSelect

/** Delivery attempts per recipient before it's marked failed. */
export const BROADCAST_ATTEMPTS = 3

export interface PlanJob {
  broadcastId: string
  /** The send time this job was queued for (a re-schedule makes it stale). */
  scheduledAt: string | null
}
export interface DeliverJob {
  recipientId: string
}

/** What a push broadcast needs: the push queue, and live inbox counts. */
export interface PushDeps {
  queue: Queue
  publish: (userId: string, event: RealtimeEvent) => Promise<void>
}

/** People per inbox write and push job. */
const PUSH_BATCH = 500

/** BullMQ job ids can't contain ":". */
export const planJobId = (id: string, scheduledAt: Date | null) =>
  `plan-${id}-${scheduledAt?.getTime() ?? "now"}`
const deliverJobId = (recipientId: string, attempt: number) =>
  `deliver-${recipientId}-${attempt}`

/** One delivery job per recipient (same id twice = queued once). */
export async function enqueueDeliveries(
  queue: Queue,
  rows: { id: string; attempts: number }[]
) {
  for (let i = 0; i < rows.length; i += 500)
    await queue.addBulk(
      rows.slice(i, i + 500).map((r) => ({
        name: "deliver",
        data: { recipientId: r.id } satisfies DeliverJob,
        opts: {
          jobId: deliverJobId(r.id, r.attempts),
          attempts: BROADCAST_ATTEMPTS,
          backoff: { type: "exponential", delay: 30_000 },
        },
      }))
    )
}

/** The email as one user gets it (also the admin's preview and test). */
export function renderBroadcast(
  env: Pick<Env, "API_URL" | "WEB_URL" | "BETTER_AUTH_SECRET">,
  b: Pick<
    BroadcastRow,
    "kind" | "subject" | "preheader" | "bodyMd" | "ctaLabel" | "ctaUrl"
  >,
  to: { id: string; email: string }
): EmailMessage {
  const token = encodeURIComponent(
    unsubscribeToken(env.BETTER_AUTH_SECRET, to.id)
  )
  return broadcastEmail({
    to: to.email,
    kind: b.kind,
    subject: b.subject,
    preheader: b.preheader,
    bodyMd: b.bodyMd,
    ctaLabel: b.ctaLabel,
    ctaUrl: b.ctaUrl,
    unsubscribe:
      b.kind === "marketing"
        ? {
            page: `${env.WEB_URL.replace(/\/$/, "")}/unsubscribe?token=${token}`,
            oneClick: `${env.API_URL.replace(/\/$/, "")}/v1/public/email/unsubscribe?token=${token}`,
          }
        : undefined,
  })
}

/**
 * Sends a broadcast: `plan` writes one recipient row per user (unique, so
 * running it twice adds nobody twice) and returns the rows to deliver;
 * `deliver` sends to one recipient, checking again that they may get it.
 * Used by the worker (BroadcastProcessor); a plain class so tests can run
 * it with a fake transport.
 */
export class BroadcastDelivery {
  private readonly logger = new Logger(BroadcastDelivery.name)

  constructor(
    private readonly db: Database,
    private readonly env: Pick<
      Env,
      "API_URL" | "WEB_URL" | "BETTER_AUTH_SECRET"
    >,
    private readonly sendMail: SendMail,
    private readonly push?: PushDeps
  ) {}

  /** Recipients to deliver to (none when the job is stale). */
  async plan(job: PlanJob): Promise<{ id: string; attempts: number }[]> {
    const [b] = await this.db
      .select()
      .from(broadcasts)
      .where(eq(broadcasts.id, job.broadcastId))
    if (!b) return []
    const stale =
      (b.scheduledAt?.toISOString() ?? null) !== job.scheduledAt ||
      !["scheduled", "sending"].includes(b.status)
    if (stale) return []
    if (b.status === "scheduled")
      await this.db
        .update(broadcasts)
        .set({ status: "sending", startedAt: new Date() })
        .where(and(eq(broadcasts.id, b.id), eq(broadcasts.status, "scheduled")))
    const people = await resolveAudience(
      this.db,
      b.kind,
      b.audience as BroadcastAudience,
      b.channel
    )
    for (let i = 0; i < people.length; i += 500)
      await this.db
        .insert(broadcastRecipients)
        .values(
          people.slice(i, i + 500).map((p) => ({
            broadcastId: b.id,
            userId: p.id,
            email: p.email,
          }))
        )
        .onConflictDoNothing()
    const queued = await this.db
      .select({
        id: broadcastRecipients.id,
        attempts: broadcastRecipients.attempts,
      })
      .from(broadcastRecipients)
      .where(
        and(
          eq(broadcastRecipients.broadcastId, b.id),
          eq(broadcastRecipients.status, "queued")
        )
      )
    if (b.channel === "push") {
      await this.deliverPush(
        b,
        queued.map((q) => q.id)
      )
      await this.finish(b.id)
      return []
    }
    if (!queued.length) await this.finish(b.id)
    return queued
  }

  /**
   * A push broadcast, all at once: an inbox row for everyone, and pushes to
   * their phones (ADR-0031). Recipients with a phone are `sent`; without
   * one, `skipped` (they still have it in the bell). Inbox rows and marks
   * are written together, so a retried plan writes nobody twice.
   */
  private async deliverPush(b: BroadcastRow, recipientIds: string[]) {
    if (!this.push) throw new Error("Push broadcasts need the push queue")
    const type =
      b.kind === "marketing" ? "platform.news" : "platform.announcement"
    for (let i = 0; i < recipientIds.length; i += PUSH_BATCH) {
      const ids = recipientIds.slice(i, i + PUSH_BATCH)
      const { job, userIds } = await this.db.transaction(async (tx) => {
        const rows = await tx
          .select({
            id: broadcastRecipients.id,
            userId: broadcastRecipients.userId,
          })
          .from(broadcastRecipients)
          .where(
            and(
              inArray(broadcastRecipients.id, ids),
              eq(broadcastRecipients.status, "queued")
            )
          )
          .for("update")
        const people = rows.flatMap((r) =>
          r.userId ? [{ id: r.id, userId: r.userId }] : []
        )
        const now = new Date()
        if (!people.length) return { job: null, userIds: [] }
        const inbox = await tx
          .insert(notifications)
          .values(
            people.map((p) => ({
              userId: p.userId,
              workspaceId: null,
              type,
              title: b.subject,
              body: b.bodyMd,
              path: b.pushPath,
              broadcastId: b.id,
            }))
          )
          .returning({ id: notifications.id, userId: notifications.userId })
        const devices = await tx
          .select({ userId: pushDevices.userId, token: pushDevices.token })
          .from(pushDevices)
          .where(
            inArray(
              pushDevices.userId,
              people.map((p) => p.userId)
            )
          )
        const phones = new Set(devices.map((d) => d.userId))
        const reached = people.filter((p) => phones.has(p.userId))
        const missed = people.filter((p) => !phones.has(p.userId))
        if (reached.length)
          await tx
            .update(broadcastRecipients)
            .set({ status: "sent", sentAt: now, error: null })
            .where(
              inArray(
                broadcastRecipients.id,
                reached.map((p) => p.id)
              )
            )
        if (missed.length)
          await tx
            .update(broadcastRecipients)
            .set({ status: "skipped", error: "No phone: in the bell only" })
            .where(
              inArray(
                broadcastRecipients.id,
                missed.map((p) => p.id)
              )
            )
        const rowFor = new Map(inbox.map((r) => [r.userId, r.id]))
        const job: PushJob | null = devices.length
          ? {
              type,
              title: b.subject,
              body: b.bodyMd,
              data: { type, path: b.pushPath, workspace: null },
              tokens: [...new Set(devices.map((d) => d.token))],
              source: "announcement",
              broadcastId: b.id,
              notificationIds: Object.fromEntries(
                devices.flatMap((d) => {
                  const id = rowFor.get(d.userId)
                  return id ? [[d.token, id]] : []
                })
              ),
            }
          : null
        return { job, userIds: people.map((p) => p.userId) }
      })
      if (job)
        await this.push.queue.add("send", job, {
          ...PUSH_JOB_OPTS,
          jobId: `broadcast-${b.id}-${i}`,
        })
      await this.announceUnread(userIds)
    }
  }

  /** Each user's new unread count, to their open apps. Never throws. */
  private async announceUnread(userIds: string[]) {
    if (!userIds.length || !this.push) return
    try {
      const rows = await this.db
        .select({ userId: notifications.userId, n: count() })
        .from(notifications)
        .where(
          and(
            inArray(notifications.userId, userIds),
            isNull(notifications.readAt)
          )
        )
        .groupBy(notifications.userId)
      await Promise.all(
        rows.map((r) =>
          this.push!.publish(r.userId, { type: "notifications", unread: r.n })
        )
      )
    } catch (err) {
      this.logger.warn({ err }, "Couldn't announce unread notifications")
    }
  }

  /**
   * Sends to one recipient. Throws to have BullMQ retry, except on the last
   * attempt (`final`), which marks the recipient failed instead.
   */
  async deliver(recipientId: string, final: boolean): Promise<void> {
    const [row] = await this.db
      .select({
        r: broadcastRecipients,
        b: broadcasts,
        u: {
          id: user.id,
          email: user.email,
          emailVerified: user.emailVerified,
          banned: user.banned,
          banExpires: user.banExpires,
          marketingEmails: user.marketingEmails,
        },
      })
      .from(broadcastRecipients)
      .innerJoin(broadcasts, eq(broadcasts.id, broadcastRecipients.broadcastId))
      .leftJoin(user, eq(user.id, broadcastRecipients.userId))
      .where(eq(broadcastRecipients.id, recipientId))
    if (!row || row.r.status !== "queued") return
    const { r, b, u } = row
    const skip = async (why: string) => {
      await this.mark(r.id, { status: "skipped", error: why })
      await this.finish(b.id)
    }
    if (b.status === "cancelled") return skip("Cancelled")
    if (!u) return skip("Account deleted")
    const banned = u.banned && (!u.banExpires || u.banExpires > new Date())
    if (banned || !u.emailVerified) return skip("Can't get email now")
    if (b.kind === "marketing" && !u.marketingEmails)
      return skip("Unsubscribed")

    try {
      await this.sendMail(renderBroadcast(this.env, b, u))
      await this.mark(r.id, {
        status: "sent",
        sentAt: new Date(),
        error: null,
        attempts: r.attempts + 1,
      })
    } catch (err) {
      const message = (err as Error).message.slice(0, 500)
      if (!final) {
        await this.mark(r.id, { attempts: r.attempts + 1, error: message })
        throw err
      }
      this.logger.warn(`Broadcast ${b.id} to ${u.email} failed: ${message}`)
      await this.mark(r.id, {
        status: "failed",
        attempts: r.attempts + 1,
        error: message,
      })
    }
    await this.finish(b.id)
  }

  private mark(
    id: string,
    values: Partial<typeof broadcastRecipients.$inferInsert>
  ) {
    return this.db
      .update(broadcastRecipients)
      .set(values)
      .where(eq(broadcastRecipients.id, id))
  }

  /** Sent once nobody is left in the queue. */
  private async finish(broadcastId: string) {
    await this.db
      .update(broadcasts)
      .set({ status: "sent", sentAt: new Date() })
      .where(
        and(
          eq(broadcasts.id, broadcastId),
          eq(broadcasts.status, "sending"),
          notExists(
            this.db
              .select({ one: sql`1` })
              .from(broadcastRecipients)
              .where(
                and(
                  eq(broadcastRecipients.broadcastId, broadcastId),
                  eq(broadcastRecipients.status, "queued")
                )
              )
          )
        )
      )
  }
}
