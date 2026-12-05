import { InjectQueue } from "@nestjs/bullmq"
import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common"
import type {
  Broadcast,
  BroadcastAudience,
  BroadcastAudienceCount,
  BroadcastAudienceCountQuery,
  BroadcastChannel,
  BroadcastCounts,
  BroadcastPushReport,
  BroadcastKind,
  BroadcastPreview,
  BroadcastRecipientList,
  BroadcastRecipientsQuery,
  SaveBroadcastInput,
  SendBroadcastInput,
} from "@workspace/contracts"
import {
  broadcastRecipients,
  broadcasts,
  notifications,
  organization,
  pushDeliveries,
  pushDevices,
  user,
} from "@workspace/db"
import type { Queue } from "bullmq"
import { and, count, desc, eq, inArray, sql } from "drizzle-orm"

import { RequestContext } from "../../common/context/request-context.js"
import { ENV, type Env } from "../../core/config/env.js"
import { InjectDb, type Database } from "../../core/database/database.module.js"
import { QUEUES } from "../../core/queue/queue.module.js"
import { AuditService } from "../../iam/audit/audit.service.js"
import { MailService } from "../../mail/mail.service.js"
import {
  PUSH_JOB_OPTS,
  type PushJob,
} from "../../modules/notifications/notifications.service.js"
import {
  audienceFilter,
  consents,
  hasPhone,
  reachable,
  resolveAudience,
} from "./broadcast-audience.js"
import {
  enqueueDeliveries,
  type PlanJob,
  planJobId,
  renderBroadcast,
} from "./broadcast-delivery.js"

type Row = typeof broadcasts.$inferSelect

const EMPTY_COUNTS: BroadcastCounts = {
  total: 0,
  queued: 0,
  sent: 0,
  failed: 0,
  skipped: 0,
}

/**
 * Admin broadcasts: drafts, the audience count, preview, test, send,
 * schedule, cancel and retry. Delivery runs in the worker
 * (BroadcastDelivery).
 */
@Injectable()
export class BroadcastsService {
  constructor(
    @InjectDb() private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly ctx: RequestContext,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    @InjectQueue(QUEUES.broadcasts) private readonly queue: Queue,
    @InjectQueue(QUEUES.push) private readonly pushQueue: Queue
  ) {}

  async list(): Promise<{ items: Broadcast[] }> {
    const rows = await this.db
      .select()
      .from(broadcasts)
      .orderBy(desc(broadcasts.createdAt))
      .limit(100)
    return { items: await this.toDtos(rows) }
  }

  async get(id: string): Promise<Broadcast> {
    const [dto] = await this.toDtos([await this.require(id)])
    return dto!
  }

  async create(input: SaveBroadcastInput): Promise<Broadcast> {
    const [row] = await this.db
      .insert(broadcasts)
      .values({ ...this.values(input), createdByUserId: this.ctx.userId })
      .returning()
    return this.get(row!.id)
  }

  async update(id: string, input: SaveBroadcastInput): Promise<Broadcast> {
    this.assertDraft(await this.require(id))
    await this.db
      .update(broadcasts)
      .set(this.values(input))
      .where(eq(broadcasts.id, id))
    return this.get(id)
  }

  async remove(id: string): Promise<void> {
    this.assertDraft(await this.require(id))
    await this.db.delete(broadcasts).where(eq(broadcasts.id, id))
  }

  async audienceCount(
    q: BroadcastAudienceCountQuery
  ): Promise<BroadcastAudienceCount> {
    const audience = q.audience as BroadcastAudience
    const kind = q.kind as BroadcastKind
    const channel = (q.channel ?? "email") as BroadcastChannel
    const who = and(
      audienceFilter(this.db, audience),
      reachable(),
      consents(kind, channel)
    )
    const [{ n, phones } = { n: 0, phones: 0 }] = await this.db
      .select({
        n: count(),
        phones: sql<number>`count(*) filter (where ${hasPhone()})::int`,
      })
      .from(user)
      .where(who)
    const result: BroadcastAudienceCount = {
      count: n,
      unknownEmails: [],
      excludedEmails: [],
      unknownWorkspaces: [],
      withPhone: channel === "push" ? phones : null,
    }
    if (audience.type === "workspaces") {
      const found = await this.db
        .select({ slug: organization.slug })
        .from(organization)
        .where(inArray(organization.slug, audience.slugs))
      const known = new Set(found.map((f) => f.slug))
      result.unknownWorkspaces = audience.slugs.filter((s) => !known.has(s))
    }
    if (audience.type !== "emails") return result
    const found = await this.db
      .select({
        email: sql<string>`lower(${user.email})`,
        ok: sql<boolean>`(${and(reachable(), consents(kind, channel) ?? sql`true`)})`,
      })
      .from(user)
      .where(audienceFilter(this.db, audience))
    const known = new Map(found.map((f) => [f.email, f.ok]))
    result.unknownEmails = audience.emails.filter((e) => !known.has(e))
    result.excludedEmails = audience.emails.filter(
      (e) => known.get(e) === false
    )
    return result
  }

  /** The email as recipients will see it (the admin's own links). */
  preview(input: SaveBroadcastInput): BroadcastPreview {
    const m = renderBroadcast(this.env, this.values(input), {
      id: this.ctx.userId,
      email: "you@example.com",
    })
    return { subject: m.subject, html: m.html, text: m.text }
  }

  /**
   * Sends the saved email to the admin, subject marked [Test]; a push goes
   * to the admin's own phones (not to their inbox).
   */
  async test(id: string): Promise<void> {
    const b = await this.require(id)
    if (b.channel === "push") return this.testPush(b)
    const [me] = await this.db
      .select({ id: user.id, email: user.email })
      .from(user)
      .where(eq(user.id, this.ctx.userId))
    if (!me) throw new NotFoundException()
    const m = renderBroadcast(this.env, b, me)
    await this.mail.send({ ...m, subject: `[Test] ${m.subject}` })
  }

  private async testPush(b: Row) {
    const tokens = await this.db
      .select({ token: pushDevices.token })
      .from(pushDevices)
      .where(eq(pushDevices.userId, this.ctx.userId))
    if (!tokens.length)
      throw new UnprocessableEntityException({
        message:
          "None of your phones gets push notifications. Sign in to the app and turn them on first.",
        code: "no_push_device",
      })
    const type =
      b.kind === "marketing" ? "platform.news" : "platform.announcement"
    const job: PushJob = {
      type,
      title: `[Test] ${b.subject}`,
      body: b.bodyMd,
      data: { type, path: b.pushPath, workspace: null },
      tokens: tokens.map((t) => t.token),
      source: "test",
      broadcastId: b.id,
    }
    await this.pushQueue.add("send", job, PUSH_JOB_OPTS)
  }

  /** Sends now, or at `scheduledAt`. Drafts only. */
  async send(id: string, input: SendBroadcastInput): Promise<Broadcast> {
    const b = await this.require(id)
    this.assertDraft(b)
    const at = input.scheduledAt ? new Date(input.scheduledAt) : null
    if (at && at.getTime() < Date.now() - 60_000)
      throw new UnprocessableEntityException({
        message: "Pick a time in the future",
        code: "schedule_in_past",
      })
    const { count: reach } = await this.audienceCount({
      kind: b.kind,
      channel: b.channel,
      audience: b.audience as BroadcastAudience,
    })
    if (!reach)
      throw new UnprocessableEntityException({
        message:
          b.kind === "marketing"
            ? b.channel === "push"
              ? "Nobody in this audience has turned on News from Billleaf"
              : "Nobody in this audience has opted in to product news"
            : "Nobody in this audience can get email",
        code: "empty_audience",
      })
    const scheduled = at && at.getTime() > Date.now()
    await this.db
      .update(broadcasts)
      .set(
        scheduled
          ? { status: "scheduled", scheduledAt: at }
          : { status: "sending", scheduledAt: null, startedAt: new Date() }
      )
      .where(eq(broadcasts.id, id))
    const when = scheduled ? at : null
    await this.queue.add(
      "plan",
      {
        broadcastId: id,
        scheduledAt: when?.toISOString() ?? null,
      } satisfies PlanJob,
      {
        jobId: planJobId(id, when),
        delay: when ? when.getTime() - Date.now() : 0,
        attempts: 3,
      }
    )
    await this.audit.record(
      scheduled ? "admin.broadcast_scheduled" : "admin.broadcast_sent",
      {
        workspaceId: null,
        resourceType: "broadcast",
        resourceId: id,
        metadata: {
          kind: b.kind,
          channel: b.channel,
          subject: b.subject,
          audience: b.audience,
          recipients: reach,
          scheduledAt: when?.toISOString() ?? null,
        },
      }
    )
    return this.get(id)
  }

  /**
   * A scheduled email goes back to draft. One that's sending stops: people
   * not reached yet are skipped.
   */
  async cancel(id: string): Promise<Broadcast> {
    const b = await this.require(id)
    if (b.status === "scheduled") {
      await this.queue.remove(planJobId(id, b.scheduledAt))
      await this.db
        .update(broadcasts)
        .set({ status: "draft", scheduledAt: null })
        .where(eq(broadcasts.id, id))
    } else if (b.status === "sending") {
      await this.db
        .update(broadcasts)
        .set({ status: "cancelled" })
        .where(eq(broadcasts.id, id))
    } else
      throw new ConflictException({
        message: "Only a scheduled or sending email can be cancelled",
        code: "broadcast_not_cancellable",
      })
    await this.audit.record("admin.broadcast_cancelled", {
      workspaceId: null,
      resourceType: "broadcast",
      resourceId: id,
      metadata: { subject: b.subject, was: b.status },
    })
    return this.get(id)
  }

  /** Queues the failed recipients again. */
  async retryFailed(id: string): Promise<Broadcast> {
    const b = await this.require(id)
    if (b.status !== "sent" && b.status !== "sending")
      throw new ConflictException({
        message: "Only a sent email can be retried",
        code: "broadcast_not_sent",
      })
    const failed = await this.db
      .update(broadcastRecipients)
      .set({ status: "queued", error: null })
      .where(
        and(
          eq(broadcastRecipients.broadcastId, id),
          eq(broadcastRecipients.status, "failed")
        )
      )
      .returning({
        id: broadcastRecipients.id,
        attempts: broadcastRecipients.attempts,
      })
    if (!failed.length) return this.get(id)
    await this.db
      .update(broadcasts)
      .set({ status: "sending", sentAt: null })
      .where(eq(broadcasts.id, id))
    await enqueueDeliveries(this.queue, failed)
    await this.audit.record("admin.broadcast_retried", {
      workspaceId: null,
      resourceType: "broadcast",
      resourceId: id,
      metadata: { subject: b.subject, recipients: failed.length },
    })
    return this.get(id)
  }

  async recipients(
    id: string,
    q: BroadcastRecipientsQuery
  ): Promise<BroadcastRecipientList> {
    await this.require(id)
    const rows = await this.db
      .select()
      .from(broadcastRecipients)
      .where(
        and(
          eq(broadcastRecipients.broadcastId, id),
          q.status ? eq(broadcastRecipients.status, q.status) : undefined
        )
      )
      .orderBy(
        sql`case ${broadcastRecipients.status} when 'failed' then 0 else 1 end`,
        desc(broadcastRecipients.updatedAt)
      )
      .limit(200)
    return {
      items: rows.map((r) => ({
        id: r.id,
        email: r.email,
        status: r.status,
        error: r.error,
        sentAt: r.sentAt?.toISOString() ?? null,
      })),
    }
  }

  /** Everyone the audience reaches right now (used by tests and planning). */
  reach(b: Pick<Row, "kind" | "audience"> & { channel?: BroadcastChannel }) {
    return resolveAudience(
      this.db,
      b.kind,
      b.audience as BroadcastAudience,
      b.channel
    )
  }

  private values(input: SaveBroadcastInput) {
    const push = input.channel === "push"
    return {
      kind: input.kind,
      channel: push ? ("push" as const) : ("email" as const),
      pushPath: push ? (input.pushPath ?? null) : null,
      subject: input.subject,
      preheader: input.preheader || null,
      bodyMd: input.bodyMd,
      ctaLabel: input.ctaLabel || null,
      ctaUrl: input.ctaUrl || null,
      audience: input.audience as BroadcastAudience,
    }
  }

  private assertDraft(b: Row) {
    if (b.status !== "draft")
      throw new ConflictException({
        message: "This email has been sent or scheduled; cancel it to edit",
        code: "broadcast_not_draft",
      })
  }

  private async require(id: string): Promise<Row> {
    const [b] = await this.db
      .select()
      .from(broadcasts)
      .where(eq(broadcasts.id, id))
    if (!b) throw new NotFoundException("Email not found")
    return b
  }

  private async toDtos(rows: Row[]): Promise<Broadcast[]> {
    if (!rows.length) return []
    const ids = rows.map((r) => r.id)
    const pushIds = rows
      .filter((r) => r.channel === "push" && r.status !== "draft")
      .map((r) => r.id)
    const [counts, authors, reports] = await Promise.all([
      this.db
        .select({
          id: broadcastRecipients.broadcastId,
          status: broadcastRecipients.status,
          n: count(),
        })
        .from(broadcastRecipients)
        .where(inArray(broadcastRecipients.broadcastId, ids))
        .groupBy(broadcastRecipients.broadcastId, broadcastRecipients.status),
      this.db
        .select({ id: user.id, name: user.name, email: user.email })
        .from(user)
        .where(
          inArray(
            user.id,
            rows.flatMap((r) => (r.createdByUserId ? [r.createdByUserId] : []))
          )
        ),
      this.pushReports(pushIds),
    ])
    const byId = new Map<string, BroadcastCounts>()
    for (const c of counts) {
      const t = byId.get(c.id) ?? { ...EMPTY_COUNTS }
      t[c.status] += c.n
      t.total += c.n
      byId.set(c.id, t)
    }
    const people = new Map(authors.map((a) => [a.id, a]))
    return rows.map((r) => {
      const a = r.createdByUserId ? people.get(r.createdByUserId) : undefined
      return {
        id: r.id,
        kind: r.kind,
        channel: r.channel,
        pushPath: (r.pushPath as Broadcast["pushPath"]) ?? null,
        subject: r.subject,
        preheader: r.preheader,
        bodyMd: r.bodyMd,
        ctaLabel: r.ctaLabel,
        ctaUrl: r.ctaUrl,
        audience: r.audience as BroadcastAudience,
        status: r.status,
        scheduledAt: r.scheduledAt?.toISOString() ?? null,
        startedAt: r.startedAt?.toISOString() ?? null,
        sentAt: r.sentAt?.toISOString() ?? null,
        createdBy: a ? { name: a.name, email: a.email } : null,
        counts: byId.get(r.id) ?? { ...EMPTY_COUNTS },
        pushReport: reports.get(r.id) ?? null,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      }
    })
  }

  /** Inbox rows, opens and what Expo said, per push broadcast. */
  private async pushReports(ids: string[]) {
    const out = new Map<string, BroadcastPushReport>()
    if (!ids.length) return out
    const [inbox, pushes] = await Promise.all([
      this.db
        .select({
          id: notifications.broadcastId,
          n: count(),
          read: sql<number>`count(${notifications.readAt})::int`,
        })
        .from(notifications)
        .where(inArray(notifications.broadcastId, ids))
        .groupBy(notifications.broadcastId),
      this.db
        .select({
          id: pushDeliveries.broadcastId,
          n: count(),
          delivered: sql<number>`count(*) filter (where ${pushDeliveries.status} = 'delivered')::int`,
          failed: sql<number>`count(*) filter (where ${pushDeliveries.status} in ('refused', 'failed', 'gone'))::int`,
        })
        .from(pushDeliveries)
        .where(
          and(
            inArray(pushDeliveries.broadcastId, ids),
            eq(pushDeliveries.source, "announcement")
          )
        )
        .groupBy(pushDeliveries.broadcastId),
    ])
    const sent = new Map(pushes.map((p) => [p.id, p]))
    for (const id of ids) {
      const i = inbox.find((x) => x.id === id)
      const p = sent.get(id)
      out.set(id, {
        inbox: i?.n ?? 0,
        opened: i?.read ?? 0,
        pushes: {
          sent: p?.n ?? 0,
          delivered: p?.delivered ?? 0,
          failed: p?.failed ?? 0,
        },
      })
    }
    return out
  }
}
