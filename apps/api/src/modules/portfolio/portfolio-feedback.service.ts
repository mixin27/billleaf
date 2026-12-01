import { createHmac, timingSafeEqual } from "node:crypto"

import {
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common"
import {
  HIRE_BUDGETS,
  type HireBudget,
  type HireInquiryInput,
  type PortalTestimonial,
  type PortalTestimonialInput,
  type PortfolioInquiry,
  type PortfolioTestimonial,
  type TestimonialStatus,
} from "@workspace/contracts"
import { hireInquiryEmail, testimonialReceivedEmail } from "@workspace/emails"

import { RequestContext } from "../../common/context/request-context.js"
import { ENV, type Env } from "../../core/config/env.js"
import { AuditService } from "../../iam/audit/audit.service.js"
import { MailService } from "../../mail/mail.service.js"
import { ClientsService } from "../clients/clients.service.js"
import { NotificationsService } from "../notifications/notifications.service.js"
import { WorkspaceProfileService } from "../workspace/workspace-profile.service.js"
import {
  type InquiryRow,
  PortfolioFeedbackRepository,
  type TestimonialRow,
} from "./portfolio-feedback.repository.js"
import { PortfolioRepository } from "./portfolio.repository.js"
import { PortfolioAnalyticsService } from "./portfolio-analytics.service.js"

type Meta = { ip?: string; userAgent?: string }

/** The form must be open this long before sending (bots are instant). */
export const HIRE_MIN_AGE_MS = 3_000
/** And not older than this (a stale or replayed token). */
export const HIRE_MAX_AGE_MS = 2 * 3600_000
export const TURNSTILE_VERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify"

/** Requests a workspace takes a day; more are dropped quietly. */
export const HIRE_DAILY_CAP = 20

const toTestimonial = (
  r: TestimonialRow & { clientName: string }
): PortfolioTestimonial => ({
  id: r.id,
  clientId: r.clientId,
  clientName: r.clientName,
  body: r.body,
  authorName: r.authorName,
  authorRole: r.authorRole,
  status: r.status as TestimonialStatus,
  createdAt: r.createdAt.toISOString(),
  approvedAt: r.approvedAt?.toISOString() ?? null,
})

const toInquiry = (r: InquiryRow): PortfolioInquiry => ({
  id: r.id,
  name: r.name,
  email: r.email,
  company: r.company,
  message: r.message,
  budget: (r.budget as HireBudget | null) ?? null,
  status: r.status as PortfolioInquiry["status"],
  clientId: r.clientId,
  createdAt: r.createdAt.toISOString(),
})

/**
 * What the public portfolio collects (ADR-0022): testimonials written by
 * clients in the portal, shown once the owner approves them, and "Hire me"
 * requests, kept in an inbox. Notices never fail the request.
 */
@Injectable()
export class PortfolioFeedbackService {
  private readonly logger = new Logger(PortfolioFeedbackService.name)

  constructor(
    private readonly repo: PortfolioFeedbackRepository,
    private readonly pages: PortfolioRepository,
    private readonly ctx: RequestContext,
    private readonly profile: WorkspaceProfileService,
    private readonly mail: MailService,
    private readonly clients: ClientsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly analytics: PortfolioAnalyticsService,
    @Inject(ENV) private readonly env: Env
  ) {}

  // ── Testimonials: the client, in the portal ─────────────────────────

  async portalTestimonial(): Promise<PortalTestimonial> {
    const clientId = this.ctx.portalClientId
    const [row, paid, profile] = await Promise.all([
      this.repo.testimonialForClient(clientId),
      this.repo.latestPaidInvoice(clientId),
      this.profile.get(),
    ])
    return {
      canWrite: Boolean(paid),
      businessName: profile.name,
      testimonial: row
        ? {
            body: row.body,
            authorName: row.authorName,
            authorRole: row.authorRole,
            status: row.status as TestimonialStatus,
            updatedAt: row.updatedAt.toISOString(),
          }
        : null,
    }
  }

  /**
   * Writes the client's testimonial, or rewrites it while it's pending.
   * Needs an invoice paid in full; an approved one is locked (the client
   * can ask for it to be removed instead).
   */
  async savePortalTestimonial(input: PortalTestimonialInput, meta: Meta) {
    const clientId = this.ctx.portalClientId
    const [existing, invoiceId] = await Promise.all([
      this.repo.testimonialForClient(clientId),
      this.repo.latestPaidInvoice(clientId),
    ])
    if (!invoiceId)
      throw new ForbiddenException(
        "You can write a testimonial once an invoice is paid"
      )
    if (existing && existing.status !== "pending")
      throw new ForbiddenException(
        "This testimonial has been reviewed and can't be changed"
      )
    await this.repo.upsertTestimonial({
      clientId,
      invoiceId,
      body: input.body.trim(),
      authorName: input.authorName.trim(),
      authorRole: input.authorRole?.trim() || null,
      status: "pending",
      consentAt: new Date(),
      consentEmail: this.ctx.portalEmail || null,
      ipAddress: meta.ip?.slice(0, 100) ?? null,
      userAgent: meta.userAgent?.slice(0, 500) ?? null,
    })
    if (!existing) await this.noticeTestimonial(input)
    return this.portalTestimonial()
  }

  /** The client asks for an approved testimonial to come down. */
  async requestRemoval() {
    const row = await this.repo.testimonialForClient(this.ctx.portalClientId)
    if (!row) throw new NotFoundException("No testimonial")
    if (row.status === "pending") await this.repo.deleteTestimonial(row.id)
    else await this.repo.setTestimonial(row.id, { status: "removal_requested" })
    return this.portalTestimonial()
  }

  private async noticeTestimonial(input: PortalTestimonialInput) {
    try {
      const [profile, clientName] = await Promise.all([
        this.profile.get(),
        this.repo.clientName(this.ctx.portalClientId),
      ])
      const to = await this.ownerAddresses(profile.email)
      const url = `${this.env.WEB_URL}/${encodeURIComponent(profile.slug)}/settings/portfolio`
      for (const address of to)
        await this.mail.send(
          testimonialReceivedEmail({
            to: address,
            clientName: clientName ?? "A client",
            authorName: input.authorName,
            body: input.body,
            url,
          })
        )
      await this.notifications.notify("portfolio.testimonial", {
        clientName: clientName ?? "A client",
        authorName: input.authorName,
      })
    } catch (err) {
      this.logger.error({ err }, "Failed to send a testimonial notice")
    }
  }

  // ── Testimonials: the owner ─────────────────────────────────────────

  async testimonials() {
    const rows = await this.repo.testimonials()
    // Waiting for a decision first, then the rest, newest first.
    const waiting = (s: string) =>
      s === "pending" || s === "removal_requested" ? 0 : 1
    rows.sort((a, b) => waiting(a.status) - waiting(b.status))
    return { items: rows.map(toTestimonial) }
  }

  async setTestimonialStatus(id: string, status: "approved" | "hidden") {
    const row = await this.repo.setTestimonial(id, {
      status,
      approvedAt: status === "approved" ? new Date() : null,
    })
    if (!row) throw new NotFoundException("Testimonial not found")
    await this.audit.record(`portfolio.testimonial_${status}`, {
      resourceType: "portfolio_testimonial",
      resourceId: id,
    })
    return this.testimonials()
  }

  async deleteTestimonial(id: string) {
    if (!(await this.repo.deleteTestimonial(id)))
      throw new NotFoundException("Testimonial not found")
    await this.audit.record("portfolio.testimonial_deleted", {
      resourceType: "portfolio_testimonial",
      resourceId: id,
    })
  }

  // ── "Hire me": the public form ──────────────────────────────────────

  private sign(handle: string, issuedAt: number) {
    return createHmac("sha256", this.env.BETTER_AUTH_SECRET)
      .update(`portfolio-hire:${handle}:${issuedAt}`)
      .digest("base64url")
  }

  /** A token the form sends back, proving it was open long enough. */
  async hireToken(handle: string, now = Date.now()) {
    await this.hirePage(handle)
    return {
      token: `${now}.${this.sign(handle, now)}`,
      turnstileSiteKey: this.turnstileOn ? this.env.TURNSTILE_SITE_KEY! : null,
    }
  }

  private get turnstileOn() {
    return Boolean(this.env.TURNSTILE_SITE_KEY && this.env.TURNSTILE_SECRET_KEY)
  }

  /**
   * Cloudflare Turnstile's verdict on the form's token (ADR-0023): success,
   * our action and our host. Unreachable Cloudflare keeps the request (the
   * other checks still apply); anything else that isn't a pass drops it.
   */
  private async turnstileOk(token: string | undefined, ip?: string) {
    if (!this.turnstileOn) return true
    if (!token) return false
    try {
      const res = await fetch(TURNSTILE_VERIFY_URL, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          secret: this.env.TURNSTILE_SECRET_KEY!,
          response: token,
          ...(ip ? { remoteip: ip } : {}),
        }),
        signal: AbortSignal.timeout(5_000),
      })
      if (!res.ok) {
        this.logger.warn({ status: res.status }, "Turnstile unavailable")
        return true
      }
      const r = (await res.json()) as {
        success?: boolean
        action?: string
        hostname?: string
        "error-codes"?: string[]
        metadata?: { result_with_testing_key?: boolean }
      }
      if (!r.success) return false
      // Cloudflare's test keys answer without an action; real keys always
      // carry ours. Test answers are only accepted outside production.
      const testKey =
        r.metadata?.result_with_testing_key === true &&
        this.env.NODE_ENV !== "production"
      if (r.action !== "hire" && !testKey) return false
      const host = new URL(this.env.WEB_URL).hostname
      if (r.hostname === host) return true
      // Local runs: localhost, and the host Cloudflare's test keys answer with.
      return (
        this.env.NODE_ENV !== "production" &&
        ["localhost", "127.0.0.1", "example.com"].includes(r.hostname ?? "")
      )
    } catch (err) {
      this.logger.warn({ err }, "Turnstile unreachable; keeping the request")
      return true
    }
  }

  private tokenOk(handle: string, token: string, now: number) {
    const [at, sig] = token.split(".")
    const issuedAt = Number(at)
    if (!sig || !Number.isFinite(issuedAt)) return false
    const want = Buffer.from(this.sign(handle, issuedAt))
    const got = Buffer.from(sig)
    if (want.length !== got.length || !timingSafeEqual(want, got)) return false
    const age = now - issuedAt
    return age >= HIRE_MIN_AGE_MS && age <= HIRE_MAX_AGE_MS
  }

  /** A published page with "Hire me" on (and the request scoped to it). */
  private async hirePage(handle: string) {
    const page = await this.pages.publishedByHandle(handle)
    if (!page?.hireEnabled) throw new NotFoundException("Not available")
    this.ctx.set({ workspaceId: page.workspaceId })
    return page
  }

  /**
   * Saves the request in the inbox and tells the owners. A filled
   * honeypot, a token that's bad, too new or too old, or a full day are
   * dropped quietly: the answer is the same either way.
   */
  async submitHire(
    handle: string,
    input: HireInquiryInput,
    meta: Meta,
    now = Date.now()
  ): Promise<void> {
    await this.hirePage(handle)
    if (input.website?.trim()) return
    if (!this.tokenOk(handle, input.token, now)) return
    if (!(await this.turnstileOk(input.turnstile, meta.ip))) return
    const today = await this.repo.countInquiries({
      since: new Date(now - 24 * 3600_000),
    })
    if (today >= HIRE_DAILY_CAP) return
    const row = await this.repo.insertInquiry({
      name: input.name.trim(),
      email: input.email.trim(),
      company: input.company?.trim() || null,
      message: input.message.trim(),
      budget: input.budget ?? null,
      status: "new",
      ipAddress: meta.ip?.slice(0, 100) ?? null,
      userAgent: meta.userAgent?.slice(0, 500) ?? null,
    })
    await this.analytics.countHireRequest(new Date(now))
    await this.noticeInquiry(row)
  }

  private async noticeInquiry(row: InquiryRow) {
    try {
      const profile = await this.profile.get()
      const to = await this.ownerAddresses(profile.email)
      const url = `${this.env.WEB_URL}/${encodeURIComponent(profile.slug)}/settings/portfolio`
      for (const address of to)
        await this.mail.send(
          hireInquiryEmail({
            to: address,
            name: row.name,
            email: row.email,
            company: row.company,
            budget: row.budget ? HIRE_BUDGETS[row.budget as HireBudget] : null,
            message: row.message,
            url,
          })
        )
      await this.notifications.notify("portfolio.inquiry", {
        name: row.name,
        company: row.company,
      })
    } catch (err) {
      this.logger.error({ err }, "Failed to send a hire notice")
    }
  }

  // ── "Hire me": the owner's inbox ────────────────────────────────────

  async inquiries(status?: string) {
    return { items: (await this.repo.inquiries(status)).map(toInquiry) }
  }

  /** Makes the inquiry a client (plan limits and audit as usual). */
  async convert(id: string): Promise<PortfolioInquiry> {
    if (!this.ctx.permissions.has("client.create"))
      throw new ForbiddenException("You can't add clients")
    const row = await this.repo.inquiry(id)
    if (!row) throw new NotFoundException("Inquiry not found")
    if (row.clientId) return toInquiry(row)
    const client = await this.clients.create({
      type: row.company ? "company" : "individual",
      name: row.company ?? row.name,
      email: row.email,
      notes: [
        `From your portfolio's "Hire me" form (${row.createdAt.toISOString().slice(0, 10)}).`,
        row.company ? `Contact: ${row.name}` : null,
        row.budget ? `Size: ${HIRE_BUDGETS[row.budget as HireBudget]}` : null,
        "",
        row.message,
      ]
        .filter((l) => l !== null)
        .join("\n"),
    })
    const updated = await this.repo.setInquiry(id, {
      status: "converted",
      clientId: client.id,
    })
    return toInquiry(updated!)
  }

  async archive(id: string): Promise<PortfolioInquiry> {
    const row = await this.repo.setInquiry(id, { status: "archived" })
    if (!row) throw new NotFoundException("Inquiry not found")
    return toInquiry(row)
  }

  // ── Shared ──────────────────────────────────────────────────────────

  /** The business email, else the owners (as the portal's notices). */
  private async ownerAddresses(profileEmail: string | null) {
    return profileEmail ? [profileEmail] : this.repo.ownerEmails()
  }

  /** For the settings screen and the page. */
  async counts() {
    const [testimonials, removals, inquiries] = await Promise.all([
      this.repo.countTestimonials("pending"),
      this.repo.countTestimonials("removal_requested"),
      this.repo.countInquiries({ status: "new" }),
    ])
    return { testimonials: testimonials + removals, inquiries }
  }
}
