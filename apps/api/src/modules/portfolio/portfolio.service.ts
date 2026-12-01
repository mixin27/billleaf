import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common"
import {
  clientsBand,
  type CreatePortfolioServiceInput,
  type CreatePortfolioWorkInput,
  DEFAULT_PORTFOLIO_BLOCKS,
  hoursBand,
  levelFor,
  nextGoal,
  nextTierOf,
  normalizeTiers,
  onTimeRate,
  type Portfolio,
  type PortfolioBlock,
  type PortfolioBlockKey,
  type PortfolioLeaf,
  type PortfolioService as PortfolioServiceItem,
  type PortfolioSettings,
  type PortfolioSnapshot,
  type PortfolioWork,
  portfolioHandleSchema,
  PORTFOLIO_BADGES,
  PORTFOLIO_TIERS,
  pointsFrom,
  type PublicPortfolio,
  SHOWCASE_BLOCKS,
  tiersFor,
  type UpdatePortfolioInput,
  type UpdatePortfolioServiceInput,
  type UpdatePortfolioWorkInput,
} from "@workspace/contracts"

import { EntitlementsService } from "../../billing/entitlements.service.js"
import { RequestContext } from "../../common/context/request-context.js"
import { AuditService } from "../../iam/audit/audit.service.js"
import { sniffImage } from "../files/files.service.js"
import { WorkspaceProfileService } from "../workspace/workspace-profile.service.js"
import {
  type PageRow,
  PortfolioRepository,
  type ServiceRow,
  type SnapshotRow,
  type WorkRow,
} from "./portfolio.repository.js"
import { PortfolioFeedbackRepository } from "./portfolio-feedback.repository.js"

const isUniqueViolation = (e: unknown) =>
  (e as { code?: string })?.code === "23505" ||
  (e as { cause?: { code?: string } })?.cause?.code === "23505"

const handleTaken = () =>
  new ConflictException({
    message: "That address is taken",
    code: "portfolio_handle_taken",
  })

const toSettings = (p: PageRow): PortfolioSettings => ({
  handle: p.handle,
  published: p.published,
  publishedAt: p.publishedAt?.toISOString() ?? null,
  tagline: p.tagline,
  about: p.about,
  location: p.location,
  languages: p.languages,
  website: p.website,
  blocks: normalizeBlocks(p.blocks),
  hireEnabled: p.hireEnabled,
  hireIntro: p.hireIntro,
})

/** Every known block once, in the saved order, new ones appended. */
function normalizeBlocks(saved: { key: string; enabled: boolean }[]) {
  const known = DEFAULT_PORTFOLIO_BLOCKS.map((b) => b.key)
  const seen = saved.filter((b): b is PortfolioBlock =>
    known.includes(b.key as PortfolioBlockKey)
  )
  const missing = DEFAULT_PORTFOLIO_BLOCKS.filter(
    (d) => !seen.some((b) => b.key === d.key)
  )
  return [...seen, ...missing]
}

const toService = (r: ServiceRow): PortfolioServiceItem => ({
  id: r.id,
  title: r.title,
  description: r.description,
  fromAmount: r.fromAmount,
  currency: r.currency,
  position: r.position,
})

const toWork = (r: WorkRow): PortfolioWork => ({
  id: r.id,
  projectId: r.projectId,
  title: r.title,
  summary: r.summary,
  tags: r.tags,
  year: r.year,
  clientName: r.clientName,
  position: r.position,
})

/** The leaf from a saved snapshot (P1's one-off badges read as tiers). */
function toLeaf(s: SnapshotRow): PortfolioLeaf {
  const { level, stage, stageName, levelName, progress } = levelFor(s.points)
  return {
    stage,
    stageName,
    level,
    levelName,
    progress,
    badges: normalizeTiers(s.badges).map((t) => ({
      key: t.key,
      label: PORTFOLIO_BADGES[t.key].label,
      tier: t.tier,
      tierName: PORTFOLIO_TIERS[t.tier - 1]!,
      earnedAt: t.earnedAt,
      next: nextTierOf(t.key, t.tier),
    })),
    nextGoal: s.nextGoal,
  }
}

const toSnapshot = (s: SnapshotRow): PortfolioSnapshot => ({
  ...toLeaf(s),
  points: s.points,
  stats: s.stats,
  computedAt: s.computedAt.toISOString(),
})

/**
 * The workspace's public portfolio (docs/product/portfolio.md, ADR-0021).
 * Owners edit the page; visitors read only what's published, and only
 * from the snapshot (points, stage, badges, stat bands): never invoices,
 * amounts, clients or time entries.
 */
@Injectable()
export class PortfolioService {
  constructor(
    private readonly repo: PortfolioRepository,
    private readonly ctx: RequestContext,
    private readonly entitlements: EntitlementsService,
    private readonly profile: WorkspaceProfileService,
    private readonly audit: AuditService,
    private readonly feedback: PortfolioFeedbackRepository
  ) {}

  // ── Owner ───────────────────────────────────────────────────────────

  /** The page, created on first use with the workspace slug as address. */
  private async page(): Promise<PageRow> {
    const existing = await this.repo.page()
    if (existing) return existing
    const slug = await this.repo.workspaceSlug()
    const parsed = portfolioHandleSchema.safeParse(slug ?? "")
    const free = parsed.success && !(await this.repo.handleOwner(parsed.data))
    try {
      return await this.repo.createPage({
        handle: free && parsed.success ? parsed.data : null,
        blocks: DEFAULT_PORTFOLIO_BLOCKS,
      })
    } catch (e) {
      // The slug was taken meanwhile: start without an address.
      if (!isUniqueViolation(e)) throw e
      return this.repo.createPage({
        handle: null,
        blocks: DEFAULT_PORTFOLIO_BLOCKS,
      })
    }
  }

  async get(): Promise<Portfolio> {
    const [page, services, work, snapshot, showcase] = await Promise.all([
      this.page(),
      this.repo.services(),
      this.repo.work(),
      this.repo.snapshot(),
      this.entitlements.hasFeature("portfolioShowcase"),
    ])
    const [testimonials, removals, inquiries] = await Promise.all([
      this.feedback.countTestimonials("pending"),
      this.feedback.countTestimonials("removal_requested"),
      this.feedback.countInquiries({ status: "new" }),
    ])
    return {
      settings: toSettings(page),
      services: services.map(toService),
      work: work.map(toWork),
      snapshot: snapshot ? toSnapshot(snapshot) : null,
      showcase,
      pending: { testimonials: testimonials + removals, inquiries },
    }
  }

  async update(input: UpdatePortfolioInput): Promise<Portfolio> {
    const page = await this.page()
    const values: Partial<PageRow> = {}
    if (input.handle !== undefined && input.handle !== page.handle) {
      const owner = await this.repo.handleOwner(input.handle)
      if (owner && owner !== this.ctx.workspaceId) throw handleTaken()
      values.handle = input.handle
    }
    for (const k of ["tagline", "about", "location", "website"] as const) {
      if (input[k] !== undefined) values[k] = input[k]
    }
    if (input.languages) values.languages = input.languages
    if (input.hireEnabled !== undefined) values.hireEnabled = input.hireEnabled
    if (input.hireIntro !== undefined) values.hireIntro = input.hireIntro
    if (input.blocks) values.blocks = normalizeBlocks(input.blocks)
    try {
      if (Object.keys(values).length) await this.repo.updatePage(values)
    } catch (e) {
      if (isUniqueViolation(e)) throw handleTaken()
      throw e
    }
    return this.get()
  }

  async checkHandle(raw: string) {
    const parsed = portfolioHandleSchema.safeParse(raw)
    if (!parsed.success)
      return {
        handle: raw,
        available: false,
        reason: parsed.error.issues[0]?.message ?? "Not a valid address",
      }
    const owner = await this.repo.handleOwner(parsed.data)
    const available = !owner || owner === this.ctx.workspaceId
    return {
      handle: parsed.data,
      available,
      reason: available ? null : "That address is taken",
    }
  }

  async publish(published: boolean): Promise<Portfolio> {
    const page = await this.page()
    if (published && !page.handle)
      throw new BadRequestException({
        message: "Choose the page's address first",
        code: "portfolio_handle_required",
      })
    if (page.published !== published) {
      await this.repo.updatePage({
        published,
        publishedAt: published ? new Date() : page.publishedAt,
      })
      await this.audit.record(
        published ? "portfolio.published" : "portfolio.unpublished",
        {
          resourceType: "portfolio",
          resourceId: this.ctx.workspaceId,
          metadata: { handle: page.handle },
        }
      )
    }
    if (published) await this.computeSnapshot()
    return this.get()
  }

  async refresh(): Promise<Portfolio> {
    await this.page()
    await this.computeSnapshot()
    return this.get()
  }

  // Services

  async createService(input: CreatePortfolioServiceInput) {
    await this.page()
    const row = await this.repo.insertService({
      title: input.title,
      description: input.description ?? null,
      fromAmount: input.fromAmount ?? null,
      currency: input.fromAmount ? (input.currency ?? null) : null,
      position: input.position ?? (await this.repo.countServices()),
    })
    return toService(row)
  }

  async updateService(id: string, input: UpdatePortfolioServiceInput) {
    const values = Object.fromEntries(
      Object.entries(input).filter(([, v]) => v !== undefined)
    )
    if ("fromAmount" in values && !values.fromAmount) values.currency = null
    const row = await this.repo.updateService(id, values)
    if (!row) throw new NotFoundException("Service not found")
    return toService(row)
  }

  async deleteService(id: string) {
    if (!(await this.repo.deleteService(id)))
      throw new NotFoundException("Service not found")
  }

  // Selected work

  private async assertProject(projectId: string | null | undefined) {
    if (projectId && !(await this.repo.projectInWorkspace(projectId)))
      throw new BadRequestException("That project isn't in this workspace")
  }

  async createWork(input: CreatePortfolioWorkInput) {
    await this.page()
    await this.assertProject(input.projectId)
    const row = await this.repo.insertWork({
      projectId: input.projectId ?? null,
      title: input.title,
      summary: input.summary ?? null,
      tags: input.tags ?? [],
      year: input.year ?? null,
      clientName: input.clientName ?? null,
      position: input.position ?? (await this.repo.countWork()),
    })
    return toWork(row)
  }

  async updateWork(id: string, input: UpdatePortfolioWorkInput) {
    await this.assertProject(input.projectId)
    const values = Object.fromEntries(
      Object.entries(input).filter(([, v]) => v !== undefined)
    )
    const row = await this.repo.updateWork(id, values)
    if (!row) throw new NotFoundException("Work not found")
    return toWork(row)
  }

  async deleteWork(id: string) {
    if (!(await this.repo.deleteWork(id)))
      throw new NotFoundException("Work not found")
  }

  // ── Snapshot (daily job, publish, refresh) ──────────────────────────

  /**
   * Counts → points, stage, badge tiers (kept once reached), the next goal
   * and stat bands.
   */
  async computeSnapshot(now = new Date()): Promise<SnapshotRow> {
    const [activity, previous] = await Promise.all([
      this.repo.activity(),
      this.repo.snapshot(),
    ])
    const points = pointsFrom(activity)
    const tiers = tiersFor(
      activity,
      normalizeTiers(previous?.badges ?? []),
      now
    )
    return this.repo.saveSnapshot({
      points,
      stage: levelFor(points).stage,
      badges: tiers,
      nextGoal: nextGoal(activity, tiers, now),
      // The recap's year points and the ranking's band come from their own
      // jobs; keep what they saved.
      yearPoints: previous?.yearPoints ?? 0,
      rankBand: previous?.rankBand ?? null,
      rankYear: previous?.rankYear ?? null,
      stats: {
        clients: clientsBand(activity.paidClients),
        hours: hoursBand(activity.trackedSeconds),
        onTimeRate: onTimeRate(activity.paidInvoices, activity.onTimeInvoices),
        since: new Date(activity.since).getUTCFullYear(),
      },
      computedAt: now,
    })
  }

  // ── Public ──────────────────────────────────────────────────────────

  private async published(handle: string): Promise<PageRow> {
    const parsed = portfolioHandleSchema.safeParse(handle)
    const page = parsed.success
      ? await this.repo.publishedByHandle(parsed.data)
      : null
    if (!page) throw new NotFoundException("Portfolio not found")
    this.ctx.set({ workspaceId: page.workspaceId })
    return page
  }

  /** What a visitor sees: published, enabled, allowed blocks only. */
  async publicPage(handle: string): Promise<PublicPortfolio> {
    const page = await this.published(handle)
    const [profile, showcase, snapshot] = await Promise.all([
      this.profile.get(),
      this.entitlements.hasFeature("portfolioShowcase"),
      this.repo.snapshot().then((s) => s ?? this.computeSnapshot()),
    ])
    // Free: the basic blocks only, in the default order.
    const saved = normalizeBlocks(page.blocks)
    const enabled = (k: PortfolioBlockKey) =>
      saved.find((b) => b.key === k)?.enabled ?? false
    const blocks = (showcase ? saved : DEFAULT_PORTFOLIO_BLOCKS)
      .map((b) => b.key)
      .filter((k) => enabled(k) && (showcase || !SHOWCASE_BLOCKS.includes(k)))
    const shows = (k: PortfolioBlockKey) => blocks.includes(k)
    const [services, work, testimonials] = await Promise.all([
      shows("services") ? this.repo.services() : [],
      shows("work") ? this.repo.work() : [],
      shows("testimonials") ? this.feedback.approvedTestimonials() : [],
    ])
    return {
      handle: page.handle!,
      name: profile.name,
      logoPath: profile.logoUrl
        ? `/v1/public/portfolio/${page.handle}/logo`
        : null,
      tagline: page.tagline,
      about: page.about,
      location: page.location,
      languages: page.languages,
      website: page.website,
      blocks,
      services: services.map((s) => {
        const { position: _p, ...rest } = toService(s)
        return rest
      }),
      work: work.map((w) => {
        const { position: _p, projectId: _project, ...rest } = toWork(w)
        return rest
      }),
      stats: shows("stats") ? snapshot.stats : null,
      leaf: shows("leaf") ? toLeaf(snapshot) : null,
      testimonials,
      hire: { enabled: page.hireEnabled, intro: page.hireIntro },
    }
  }

  /** The workspace logo for a published page (bytes and type). */
  async publicLogo(
    handle: string
  ): Promise<{ body: Buffer; contentType: string } | null> {
    await this.published(handle)
    const body = await this.profile.logoImage()
    const type = body ? sniffImage(body) : null
    return body && type ? { body, contentType: type.contentType } : null
  }
}
