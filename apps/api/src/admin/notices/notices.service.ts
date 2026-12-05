import { Inject, Injectable, NotFoundException } from "@nestjs/common"
import {
  PUSH_BODY_MAX,
  PUSH_TITLE_MAX,
  type Notice,
  type NoticeState,
  type PublicNotice,
  type PublicStatus,
  type SaveNoticeInput,
} from "@workspace/contracts"
import { siteNotices, user } from "@workspace/db"
import { desc, eq, gt, isNull, or } from "drizzle-orm"
import type { Redis } from "ioredis"

import { RequestContext } from "../../common/context/request-context.js"
import { ENV, type Env } from "../../core/config/env.js"
import { InjectRedis } from "../../core/cache/redis.module.js"
import { InjectDb, type Database } from "../../core/database/database.module.js"
import { AuditService } from "../../iam/audit/audit.service.js"
import { FeatureFlagsService } from "../../platform/feature-flags.service.js"
import { BroadcastsService } from "../broadcasts/broadcasts.service.js"
import { MaintenanceService } from "./maintenance.service.js"

type Row = typeof siteNotices.$inferSelect

/** Notices not yet ended, as stored for the public endpoint. */
const CACHE_KEY = "billleaf:platform:notices"
const CACHE_TTL_SECONDS = 30

interface CachedNotice extends PublicNotice {
  showFrom: string
}

const iso = (d: Date | null) => (d ? d.toISOString() : null)

export function noticeState(
  n: { showFrom: Date; endsAt: Date | null },
  now = new Date()
): NoticeState {
  if (n.endsAt && n.endsAt <= now) return "ended"
  return n.showFrom > now ? "upcoming" : "showing"
}

function toPublic(r: Row): CachedNotice {
  return {
    id: r.id,
    kind: r.kind,
    title: r.title,
    body: r.body,
    linkUrl: r.linkUrl,
    startsAt: iso(r.startsAt),
    endsAt: iso(r.endsAt),
    // Incidents stay up until they're over.
    dismissible: r.kind === "incident" ? false : r.dismissible,
    showFrom: r.showFrom.toISOString(),
  }
}

/** Site-wide notices (admin CRUD) and the public status endpoint. */
@Injectable()
export class NoticesService {
  constructor(
    @InjectDb() private readonly db: Database,
    @InjectRedis() private readonly redis: Redis,
    @Inject(ENV) private readonly env: Env,
    private readonly ctx: RequestContext,
    private readonly audit: AuditService,
    private readonly maintenance: MaintenanceService,
    private readonly flags: FeatureFlagsService,
    private readonly broadcasts: BroadcastsService
  ) {}

  // ── Public ────────────────────────────────────────────────────────────

  /** Notices showing now (soonest-ending first) and maintenance mode. */
  async status(): Promise<PublicStatus> {
    const now = Date.now()
    const notices = (await this.openNotices())
      .filter(
        (n) =>
          Date.parse(n.showFrom) <= now &&
          (!n.endsAt || Date.parse(n.endsAt) > now)
      )
      .map(({ showFrom: _, ...n }) => n)
    return {
      notices,
      maintenance: await this.maintenance.get(),
      statusUrl: this.env.STATUS_URL ?? null,
      features: await this.flags.publicFeatures(),
    }
  }

  /** Every notice not ended yet (including upcoming), cached briefly. */
  private async openNotices(): Promise<CachedNotice[]> {
    const cached = await this.redis.get(CACHE_KEY).catch(() => null)
    if (cached) return JSON.parse(cached) as CachedNotice[]
    const rows = await this.db
      .select()
      .from(siteNotices)
      .where(or(isNull(siteNotices.endsAt), gt(siteNotices.endsAt, new Date())))
      .orderBy(desc(siteNotices.showFrom))
      .limit(20)
    // Incidents first, then maintenance, then news.
    const order = { incident: 0, maintenance: 1, info: 2 } as const
    const list = rows
      .map(toPublic)
      .sort((a, b) => order[a.kind] - order[b.kind])
    await this.redis
      .set(CACHE_KEY, JSON.stringify(list), "EX", CACHE_TTL_SECONDS)
      .catch(() => undefined)
    return list
  }

  private async changed() {
    await this.redis.del(CACHE_KEY).catch(() => undefined)
  }

  // ── Admin ─────────────────────────────────────────────────────────────

  async list(): Promise<{ items: Notice[] }> {
    const rows = await this.rows()
      .orderBy(desc(siteNotices.createdAt))
      .limit(100)
    return { items: rows.map((r) => this.toDto(r)) }
  }

  async get(id: string): Promise<Notice> {
    const [row] = await this.rows().where(eq(siteNotices.id, id))
    if (!row) throw new NotFoundException("Notice not found")
    return this.toDto(row)
  }

  async create(input: SaveNoticeInput): Promise<Notice> {
    const [row] = await this.db
      .insert(siteNotices)
      .values({ ...this.values(input), createdByUserId: this.ctx.userId })
      .returning({ id: siteNotices.id })
    await this.changed()
    await this.record("platform.notice.created", row!.id, input)
    if (input.alsoPush && input.kind !== "info") await this.pushNotice(input)
    return this.get(row!.id)
  }

  /**
   * A maintenance or incident notice as a push announcement to everyone,
   * sent when its banner starts showing.
   */
  private async pushNotice(input: SaveNoticeInput) {
    const cut = (s: string, max: number) =>
      s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s
    const draft = await this.broadcasts.create({
      channel: "push",
      kind: "announcement",
      subject: cut(input.title.trim(), PUSH_TITLE_MAX),
      bodyMd: cut(
        input.body?.trim() || "Open Billleaf for the details.",
        PUSH_BODY_MAX
      ),
      pushPath: "/",
      audience: { type: "all" },
    })
    const at = input.showFrom ? new Date(input.showFrom) : null
    await this.broadcasts.send(draft.id, {
      scheduledAt: at && at.getTime() > Date.now() ? at.toISOString() : null,
    })
  }

  async update(id: string, input: SaveNoticeInput): Promise<Notice> {
    const [row] = await this.db
      .update(siteNotices)
      .set(this.values(input))
      .where(eq(siteNotices.id, id))
      .returning({ id: siteNotices.id })
    if (!row) throw new NotFoundException("Notice not found")
    await this.changed()
    await this.record("platform.notice.updated", id, input)
    return this.get(id)
  }

  /** Takes the banner down now. */
  async end(id: string): Promise<Notice> {
    const now = new Date()
    const [row] = await this.db
      .update(siteNotices)
      .set({ endsAt: now })
      .where(eq(siteNotices.id, id))
      .returning({ id: siteNotices.id, title: siteNotices.title })
    if (!row) throw new NotFoundException("Notice not found")
    await this.changed()
    await this.record("platform.notice.ended", id, { title: row.title })
    return this.get(id)
  }

  async remove(id: string): Promise<void> {
    const [row] = await this.db
      .delete(siteNotices)
      .where(eq(siteNotices.id, id))
      .returning({ title: siteNotices.title })
    if (!row) throw new NotFoundException("Notice not found")
    await this.changed()
    await this.record("platform.notice.deleted", id, { title: row.title })
  }

  private rows() {
    return this.db
      .select({
        notice: siteNotices,
        creatorName: user.name,
        creatorEmail: user.email,
      })
      .from(siteNotices)
      .leftJoin(user, eq(user.id, siteNotices.createdByUserId))
      .$dynamic()
  }

  private values(input: SaveNoticeInput) {
    const date = (v: string | null | undefined) => (v ? new Date(v) : null)
    return {
      kind: input.kind,
      title: input.title.trim(),
      body: input.body?.trim() || null,
      linkUrl: input.linkUrl || null,
      startsAt: date(input.startsAt),
      endsAt: date(input.endsAt),
      showFrom: date(input.showFrom) ?? new Date(),
      dismissible: input.dismissible ?? true,
    }
  }

  private toDto(r: {
    notice: Row
    creatorName: string | null
    creatorEmail: string | null
  }): Notice {
    const n = r.notice
    const { showFrom: _, ...pub } = toPublic(n)
    return {
      ...pub,
      dismissible: n.dismissible,
      showFrom: n.showFrom.toISOString(),
      state: noticeState(n),
      createdBy:
        r.creatorEmail != null
          ? { name: r.creatorName ?? "", email: r.creatorEmail }
          : null,
      createdAt: n.createdAt.toISOString(),
      updatedAt: n.updatedAt.toISOString(),
    }
  }

  private record(action: string, id: string, metadata: object) {
    return this.audit.record(action, {
      workspaceId: null,
      resourceType: "site_notice",
      resourceId: id,
      metadata: { ...metadata },
    })
  }
}
