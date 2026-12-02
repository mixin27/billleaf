import { randomBytes } from "node:crypto"

import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common"
import {
  type CreateTimeShareInput,
  type SharedTimeReport,
  type TimeShare,
  type TimeSharePeriod,
  timeShareRange,
  type UpdateTimeShareInput,
} from "@workspace/contracts"

import { RequestContext } from "../../common/context/request-context.js"
import { localParts } from "../../common/time-zone.js"
import { ENV, type Env } from "../../core/config/env.js"
import { AuditService } from "../../iam/audit/audit.service.js"
import { todayIn } from "../documents/party-snapshot.js"
import { WorkspaceProfileService } from "../workspace/workspace-profile.service.js"
import { type ReportQuery, TimeReportsService } from "./time-reports.service.js"
import {
  type TimeShareRow,
  TimeSharesRepository,
} from "./time-shares.repository.js"

/** Entries per page of a shared report. */
const PAGE_SIZE = 100
/** A view refreshes "last viewed" at most this often. */
const VIEW_EVERY_MS = 3600_000

const gone = () =>
  new NotFoundException({
    message: "This link no longer works. Ask for a new one.",
    code: "share_unavailable",
  })

type ReportOptions = {
  title: string
  clientId: string | null
  clientName: string | null
  projectIds: string[]
  period: TimeSharePeriod
  from: string
  to: string
  billableOnly: boolean
  showAmounts: boolean
  showMembers: boolean
  page: number
}

/**
 * Time reports for people outside the workspace (ADR-0026): links anyone
 * can open, and the client portal's Time tab. Built from the same reports
 * as the Time page, as a member who can read all time but never costs,
 * profit or invoices; amounts and names only when the sharer says so.
 */
@Injectable()
export class TimeSharesService {
  constructor(
    private readonly repo: TimeSharesRepository,
    private readonly reports: TimeReportsService,
    private readonly profile: WorkspaceProfileService,
    private readonly ctx: RequestContext,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env
  ) {}

  private toDto(r: TimeShareRow): TimeShare {
    const now = Date.now()
    return {
      id: r.id,
      name: r.name,
      url: `${this.env.WEB_URL}/share/time/${r.token}`,
      clientId: r.clientId,
      clientName: r.clientName,
      projectIds: r.projectIds,
      period: r.period,
      from: r.fromDate,
      to: r.toDate,
      billableOnly: r.billableOnly,
      showAmounts: r.showAmounts,
      showMembers: r.showMembers,
      expiresAt: r.expiresAt?.toISOString() ?? null,
      revokedAt: r.revokedAt?.toISOString() ?? null,
      lastViewedAt: r.lastViewedAt?.toISOString() ?? null,
      status: r.revokedAt
        ? "revoked"
        : r.expiresAt && r.expiresAt.getTime() <= now
          ? "expired"
          : "active",
      createdAt: r.createdAt.toISOString(),
    }
  }

  private async require(id: string) {
    const r = await this.repo.get(id)
    if (!r) throw new NotFoundException("Shared report not found")
    return r
  }

  /** The client and projects must be this workspace's, and agree. */
  private async validate(clientId: string | null, projectIds: string[]) {
    if (clientId && !(await this.repo.clientExists(clientId)))
      throw new BadRequestException("Unknown client")
    const found = await this.repo.projectsOf([...new Set(projectIds)])
    if (found.length !== new Set(projectIds).size)
      throw new BadRequestException("Unknown project")
    if (clientId && found.some((p) => p.clientId !== clientId))
      throw new BadRequestException("Those projects aren't this client's")
  }

  async list() {
    return { items: (await this.repo.list()).map((r) => this.toDto(r)) }
  }

  async create(input: CreateTimeShareInput): Promise<TimeShare> {
    const clientId = input.clientId ?? null
    const projectIds = input.projectIds ?? []
    await this.validate(clientId, projectIds)
    const custom = input.period === "custom"
    const id = await this.repo.insert({
      workspaceId: this.ctx.workspaceId,
      createdBy: this.ctx.memberId,
      name: input.name,
      token: randomBytes(32).toString("base64url"),
      clientId,
      projectIds,
      period: input.period,
      fromDate: custom ? (input.from ?? null) : null,
      toDate: custom ? (input.to ?? null) : null,
      billableOnly: input.billableOnly ?? false,
      showAmounts: input.showAmounts ?? false,
      showMembers: input.showMembers ?? false,
      expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
    })
    await this.audit.record("time_share.created", {
      resourceType: "time_share",
      resourceId: id,
      metadata: { clientId, period: input.period },
    })
    return this.toDto(await this.require(id))
  }

  async update(id: string, input: UpdateTimeShareInput): Promise<TimeShare> {
    const r = await this.require(id)
    const clientId = input.clientId !== undefined ? input.clientId : r.clientId
    const projectIds = input.projectIds ?? r.projectIds
    await this.validate(clientId, projectIds)
    const period = input.period ?? r.period
    const from = input.from !== undefined ? input.from : r.fromDate
    const to = input.to !== undefined ? input.to : r.toDate
    if (period === "custom" && (!from || !to || from > to))
      throw new BadRequestException("Fixed dates need a start and an end")
    await this.repo.update(id, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      clientId,
      projectIds,
      period,
      fromDate: period === "custom" ? from : null,
      toDate: period === "custom" ? to : null,
      ...(input.billableOnly !== undefined
        ? { billableOnly: input.billableOnly }
        : {}),
      ...(input.showAmounts !== undefined
        ? { showAmounts: input.showAmounts }
        : {}),
      ...(input.showMembers !== undefined
        ? { showMembers: input.showMembers }
        : {}),
      ...(input.expiresAt !== undefined
        ? { expiresAt: input.expiresAt ? new Date(input.expiresAt) : null }
        : {}),
    })
    return this.toDto(await this.require(id))
  }

  /** The link stops working at once; it stays listed (revoked). */
  async revoke(id: string): Promise<TimeShare> {
    const r = await this.require(id)
    if (!r.revokedAt) {
      await this.repo.update(id, { revokedAt: new Date() })
      await this.audit.record("time_share.revoked", {
        resourceType: "time_share",
        resourceId: id,
      })
    }
    return this.toDto(await this.require(id))
  }

  async remove(id: string) {
    await this.require(id)
    await this.repo.remove(id)
  }

  /** A live link, or 404 for one that's unknown, revoked or expired. */
  private async open(token: string) {
    const s = token.length <= 100 ? await this.repo.byToken(token) : null
    if (!s || s.revokedAt || (s.expiresAt && s.expiresAt <= new Date()))
      throw gone()
    // Read the workspace as a member who sees all time but no costs.
    this.ctx.set({
      workspaceId: s.workspaceId,
      permissions: new Set(["time.read"]),
    })
    return s
  }

  private async rangeOf(s: {
    period: TimeSharePeriod
    fromDate: string | null
    toDate: string | null
  }) {
    const { timezone } = await this.profile.get()
    return timeShareRange(s.period, todayIn(timezone), {
      from: s.fromDate,
      to: s.toDate,
    })
  }

  async publicReport(token: string, page: number): Promise<SharedTimeReport> {
    const s = await this.open(token)
    if (
      !s.lastViewedAt ||
      Date.now() - s.lastViewedAt.getTime() > VIEW_EVERY_MS
    )
      await this.repo.markViewed(s.id)
    return this.build({
      title: s.name,
      clientId: s.clientId,
      clientName: s.clientName,
      projectIds: s.projectIds,
      period: s.period,
      ...(await this.rangeOf(s)),
      billableOnly: s.billableOnly,
      showAmounts: s.showAmounts,
      showMembers: s.showMembers,
      page,
    })
  }

  async publicCsv(token: string) {
    const s = await this.open(token)
    const range = await this.rangeOf(s)
    const content = await this.reports.detailedCsv(
      this.query({ ...s, ...range }),
      { member: s.showMembers, amounts: s.showAmounts, invoice: false }
    )
    const slug = s.name.replace(/[^\w-]+/g, "-").replace(/^-|-$/g, "") || "time"
    return {
      filename: `${slug}-${range.from}-to-${range.to}.csv`,
      content,
    }
  }

  /**
   * The client portal's Time tab: the signed-in client's projects, a month
   * at a time, when the workspace shows time there.
   */
  async portalReport(month: string | undefined, page: number) {
    const profile = await this.profile.get()
    if (profile.portalTime === "off") throw new NotFoundException()
    const clientId = this.ctx.portalClientId
    const m = month ?? todayIn(profile.timezone).slice(0, 7)
    this.ctx.set({ permissions: new Set(["time.read"]) })
    const range = timeShareRange("this_month", `${m}-01`)
    return this.build({
      title: "Time",
      clientId,
      clientName: await this.repo.clientName(clientId),
      projectIds: [],
      period: "custom",
      ...range,
      billableOnly: false,
      showAmounts: profile.portalTime === "amounts",
      showMembers: false,
      page,
    })
  }

  private query(s: {
    clientId: string | null
    projectIds: string[]
    billableOnly: boolean
    from: string
    to: string
  }): ReportQuery {
    return {
      from: s.from,
      to: s.to,
      clientId: s.clientId ? [s.clientId] : undefined,
      projectId: s.projectIds.length ? s.projectIds : undefined,
      billable: s.billableOnly ? "true" : undefined,
    }
  }

  private async build(o: ReportOptions): Promise<SharedTimeReport> {
    const profile = await this.profile.get()
    const q = this.query(o)
    const [summary, detailed] = await Promise.all([
      this.reports.summary({ ...q, groupBy: "project" }),
      this.reports.detailed({ ...q, page: o.page, pageSize: PAGE_SIZE }),
    ])
    const local = (iso: string | null) =>
      iso ? localParts(new Date(iso), profile.timezone).time.slice(0, 5) : null
    return {
      workspace: { name: profile.name, brandColor: profile.brandColor },
      title: o.title,
      clientName: o.clientName,
      period: o.period,
      from: o.from,
      to: o.to,
      locale: profile.locale,
      showAmounts: o.showAmounts,
      showMembers: o.showMembers,
      totalSeconds: summary.totalSeconds,
      billableSeconds: summary.billableSeconds,
      amounts: o.showAmounts ? summary.amounts : [],
      byProject: summary.groups.map((g) => ({
        label: g.label,
        clientName: g.detail,
        seconds: g.seconds,
        amounts: o.showAmounts ? g.amounts : [],
      })),
      byDay: summary.byDay.map((d) => ({ date: d.date, seconds: d.seconds })),
      entries: {
        items: detailed.items.map((e) => ({
          id: e.id,
          date: e.entryDate,
          start: e.hasTimes ? local(e.startedAt) : null,
          end: e.hasTimes ? local(e.endedAt) : null,
          seconds: e.durationSeconds ?? 0,
          project: e.projectName,
          task: e.taskTitle,
          description: e.description,
          tags: e.tags.map((t) => t.name),
          billable: e.billable,
          member: o.showMembers ? e.memberName : null,
        })),
        total: detailed.total,
        page: o.page,
        pageSize: PAGE_SIZE,
      },
    }
  }
}
