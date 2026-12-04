import { Injectable } from "@nestjs/common"
import {
  clients,
  invoices,
  member,
  user,
  portfolioInquiries,
  portfolioTestimonials,
} from "@workspace/db"
import {
  and,
  count,
  desc,
  eq,
  getTableColumns,
  gt,
  gte,
  sql,
} from "drizzle-orm"

import { RequestContext } from "../../common/context/request-context.js"
import { InjectDb, type Database } from "../../core/database/database.module.js"
import { invoiceSettledSql } from "../invoices/invoice-balance.js"

export type TestimonialRow = typeof portfolioTestimonials.$inferSelect
export type TestimonialValues = Omit<
  typeof portfolioTestimonials.$inferInsert,
  "id" | "workspaceId" | "createdAt" | "updatedAt"
>
export type InquiryRow = typeof portfolioInquiries.$inferSelect
export type InquiryValues = Omit<
  typeof portfolioInquiries.$inferInsert,
  "id" | "workspaceId" | "createdAt" | "updatedAt"
>

/**
 * Testimonials and "Hire me" inquiries (ADR-0022). Always scoped to the
 * request's workspace: the portal and the public page set it from their
 * session or the page's handle before calling in.
 */
@Injectable()
export class PortfolioFeedbackRepository {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly ctx: RequestContext
  ) {}

  private get ws() {
    return this.ctx.workspaceId
  }

  // ── Testimonials ────────────────────────────────────────────────────

  async testimonialForClient(clientId: string): Promise<TestimonialRow | null> {
    const [row] = await this.db
      .select()
      .from(portfolioTestimonials)
      .where(
        and(
          eq(portfolioTestimonials.workspaceId, this.ws),
          eq(portfolioTestimonials.clientId, clientId)
        )
      )
    return row ?? null
  }

  /** One per client: written, or rewritten while still pending. */
  async upsertTestimonial(values: TestimonialValues): Promise<TestimonialRow> {
    const [row] = await this.db
      .insert(portfolioTestimonials)
      .values({ ...values, workspaceId: this.ws })
      .onConflictDoUpdate({
        target: [
          portfolioTestimonials.workspaceId,
          portfolioTestimonials.clientId,
        ],
        set: { ...values, updatedAt: new Date() },
      })
      .returning()
    return row!
  }

  testimonials(): Promise<(TestimonialRow & { clientName: string })[]> {
    return this.db
      .select({
        ...getTableColumns(portfolioTestimonials),
        clientName: clients.name,
      })
      .from(portfolioTestimonials)
      .innerJoin(clients, eq(clients.id, portfolioTestimonials.clientId))
      .where(eq(portfolioTestimonials.workspaceId, this.ws))
      .orderBy(desc(portfolioTestimonials.updatedAt))
  }

  async setTestimonial(
    id: string,
    values: Partial<Pick<TestimonialRow, "status" | "approvedAt">>
  ): Promise<TestimonialRow | null> {
    const [row] = await this.db
      .update(portfolioTestimonials)
      .set({ ...values, updatedAt: new Date() })
      .where(
        and(
          eq(portfolioTestimonials.workspaceId, this.ws),
          eq(portfolioTestimonials.id, id)
        )
      )
      .returning()
    return row ?? null
  }

  async deleteTestimonial(id: string): Promise<boolean> {
    const rows = await this.db
      .delete(portfolioTestimonials)
      .where(
        and(
          eq(portfolioTestimonials.workspaceId, this.ws),
          eq(portfolioTestimonials.id, id)
        )
      )
      .returning({ id: portfolioTestimonials.id })
    return rows.length > 0
  }

  /** Approved ones for the public page, newest first. */
  approvedTestimonials(limit = 12) {
    return this.db
      .select({
        id: portfolioTestimonials.id,
        body: portfolioTestimonials.body,
        authorName: portfolioTestimonials.authorName,
        authorRole: portfolioTestimonials.authorRole,
      })
      .from(portfolioTestimonials)
      .where(
        and(
          eq(portfolioTestimonials.workspaceId, this.ws),
          eq(portfolioTestimonials.status, "approved")
        )
      )
      .orderBy(desc(portfolioTestimonials.approvedAt))
      .limit(limit)
  }

  async countTestimonials(status: string): Promise<number> {
    const [row] = await this.db
      .select({ n: count() })
      .from(portfolioTestimonials)
      .where(
        and(
          eq(portfolioTestimonials.workspaceId, this.ws),
          eq(portfolioTestimonials.status, status)
        )
      )
    return row?.n ?? 0
  }

  /**
   * The client's latest invoice paid in full (the same "paid" test as the
   * invoice list), or null: only paying clients can write a testimonial.
   */
  async latestPaidInvoice(clientId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ id: invoices.id })
      .from(invoices)
      .where(
        and(
          eq(invoices.workspaceId, this.ws),
          eq(invoices.clientId, clientId),
          eq(invoices.status, "issued"),
          gt(invoices.total, 0),
          sql`${invoiceSettledSql} >= ${invoices.total}`
        )
      )
      .orderBy(desc(invoices.issueDate))
      .limit(1)
    return row?.id ?? null
  }

  async clientName(clientId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ name: clients.name })
      .from(clients)
      .where(and(eq(clients.workspaceId, this.ws), eq(clients.id, clientId)))
    return row?.name ?? null
  }

  // ── Inquiries ───────────────────────────────────────────────────────

  async insertInquiry(values: InquiryValues): Promise<InquiryRow> {
    const [row] = await this.db
      .insert(portfolioInquiries)
      .values({ ...values, workspaceId: this.ws })
      .returning()
    return row!
  }

  inquiries(status?: string): Promise<InquiryRow[]> {
    return this.db
      .select()
      .from(portfolioInquiries)
      .where(
        and(
          eq(portfolioInquiries.workspaceId, this.ws),
          status ? eq(portfolioInquiries.status, status) : undefined
        )
      )
      .orderBy(desc(portfolioInquiries.createdAt))
      .limit(200)
  }

  async inquiry(id: string): Promise<InquiryRow | null> {
    const [row] = await this.db
      .select()
      .from(portfolioInquiries)
      .where(
        and(
          eq(portfolioInquiries.workspaceId, this.ws),
          eq(portfolioInquiries.id, id)
        )
      )
    return row ?? null
  }

  async setInquiry(
    id: string,
    values: Partial<Pick<InquiryRow, "status" | "clientId">>
  ): Promise<InquiryRow | null> {
    const [row] = await this.db
      .update(portfolioInquiries)
      .set({ ...values, updatedAt: new Date() })
      .where(
        and(
          eq(portfolioInquiries.workspaceId, this.ws),
          eq(portfolioInquiries.id, id)
        )
      )
      .returning()
    return row ?? null
  }

  async countInquiries(opts: { status?: string; since?: Date }) {
    const [row] = await this.db
      .select({ n: count() })
      .from(portfolioInquiries)
      .where(
        and(
          eq(portfolioInquiries.workspaceId, this.ws),
          opts.status ? eq(portfolioInquiries.status, opts.status) : undefined,
          opts.since ? gte(portfolioInquiries.createdAt, opts.since) : undefined
        )
      )
    return row?.n ?? 0
  }

  /** The workspace owners' addresses (for notices). */
  async ownerEmails(): Promise<string[]> {
    const rows = await this.db
      .select({ email: user.email })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(and(eq(member.organizationId, this.ws), eq(member.role, "owner")))
    return rows.map((r) => r.email)
  }
}
