import { Injectable } from "@nestjs/common"
import {
  invoices,
  organization,
  portfolioPages,
  portfolioServices,
  portfolioSnapshots,
  portfolioTestimonials,
  portfolioYearRecaps,
  portfolioWork,
  projects,
  timeEntries,
} from "@workspace/db"
import { longestMonthlyRun, type PortfolioActivity } from "@workspace/contracts"
import {
  and,
  asc,
  count,
  eq,
  gte,
  isNotNull,
  isNull,
  lt,
  sql,
  sum,
} from "drizzle-orm"

import { RequestContext } from "../../common/context/request-context.js"
import { InjectDb, type Database } from "../../core/database/database.module.js"

export type PageRow = typeof portfolioPages.$inferSelect
export type PageValues = Partial<
  Omit<typeof portfolioPages.$inferInsert, "workspaceId" | "createdAt">
>
export type ServiceRow = typeof portfolioServices.$inferSelect
export type ServiceValues = Partial<
  Omit<
    typeof portfolioServices.$inferInsert,
    "id" | "workspaceId" | "createdAt" | "updatedAt"
  >
>
export type WorkRow = typeof portfolioWork.$inferSelect
export type WorkValues = Partial<
  Omit<
    typeof portfolioWork.$inferInsert,
    "id" | "workspaceId" | "createdAt" | "updatedAt"
  >
>
export type SnapshotRow = typeof portfolioSnapshots.$inferSelect
export type RecapRow = typeof portfolioYearRecaps.$inferSelect

/**
 * Data access for the portfolio. Workspace-scoped, except the lookups a
 * public visitor or the daily job needs (by handle, published pages), which
 * never return business data.
 */
@Injectable()
export class PortfolioRepository {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly ctx: RequestContext
  ) {}

  private get ws() {
    return this.ctx.workspaceId
  }

  // ── Page ────────────────────────────────────────────────────────────

  async page(): Promise<PageRow | null> {
    const [row] = await this.db
      .select()
      .from(portfolioPages)
      .where(eq(portfolioPages.workspaceId, this.ws))
    return row ?? null
  }

  async createPage(
    values: PageValues & { blocks: PageRow["blocks"] }
  ): Promise<PageRow> {
    const [row] = await this.db
      .insert(portfolioPages)
      .values({ ...values, workspaceId: this.ws })
      .onConflictDoNothing({ target: portfolioPages.workspaceId })
      .returning()
    return row ?? (await this.page())!
  }

  async updatePage(values: PageValues): Promise<PageRow> {
    const [row] = await this.db
      .update(portfolioPages)
      .set(values)
      .where(eq(portfolioPages.workspaceId, this.ws))
      .returning()
    return row!
  }

  /** The workspace using a handle, in any workspace (null: free). */
  async handleOwner(handle: string): Promise<string | null> {
    const [row] = await this.db
      .select({ workspaceId: portfolioPages.workspaceId })
      .from(portfolioPages)
      .where(eq(portfolioPages.handle, handle))
    return row?.workspaceId ?? null
  }

  /** A published page by its handle (public). */
  async publishedByHandle(handle: string): Promise<PageRow | null> {
    const [row] = await this.db
      .select()
      .from(portfolioPages)
      .where(
        and(
          eq(portfolioPages.handle, handle),
          eq(portfolioPages.published, true)
        )
      )
    return row ?? null
  }

  /**
   * The opt-in ranking for `year` (ADR-0024), across workspaces: clears
   * every band, then, per category with at least `minMembers` opted-in,
   * published pages with points this year, ranks them by this year's
   * points and saves each page's band (null below the last). The year's
   * recaps get the same band. One transaction; counts only, never shown.
   */
  async rankAll(
    year: number,
    minMembers: number,
    bands: readonly { share: number; label: string }[]
  ): Promise<{ category: string; members: number }[]> {
    const bandCase = sql.join(
      bands.map(
        (b) => sql`when r.pos::numeric / r.n <= ${b.share} then ${b.label}`
      ),
      sql` `
    )
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`
        update ${portfolioSnapshots}
        set rank_band = null, rank_year = null
        where rank_year is not null or rank_band is not null
      `)
      const members = await tx.execute<{ category: string; members: number }>(
        sql`
          select p.category, count(*)::int as members
          from ${portfolioPages} p
          join ${portfolioSnapshots} s on s.workspace_id = p.workspace_id
          where p.published and p.ranked and p.category is not null
            and s.year_points > 0
          group by p.category
        `
      )
      for (const row of members.rows) {
        if (row.members < minMembers) continue
        await tx.execute(sql`
          with members as (
            select s.workspace_id, s.year_points
            from ${portfolioPages} p
            join ${portfolioSnapshots} s on s.workspace_id = p.workspace_id
            where p.published and p.ranked and p.category = ${row.category}
              and s.year_points > 0
          ), r as (
            select workspace_id,
              rank() over (order by year_points desc) as pos,
              count(*) over () as n
            from members
          )
          update ${portfolioSnapshots} s
          set rank_band = case ${bandCase} else null end,
              rank_year = ${year}
          from r
          where s.workspace_id = r.workspace_id
        `)
      }
      await tx.execute(sql`
        update ${portfolioYearRecaps} y
        set rank_band = case when s.rank_year = ${year} then s.rank_band end,
            category = p.category
        from ${portfolioSnapshots} s
        join ${portfolioPages} p on p.workspace_id = s.workspace_id
        where y.workspace_id = s.workspace_id and y.year = ${year}
      `)
      return members.rows
    })
  }

  /** Every published page's workspace (the daily job). */
  async publishedWorkspaces(): Promise<string[]> {
    const rows = await this.db
      .select({ workspaceId: portfolioPages.workspaceId })
      .from(portfolioPages)
      .where(eq(portfolioPages.published, true))
    return rows.map((r) => r.workspaceId)
  }

  /** The workspace's slug (a first handle suggestion). */
  async workspaceSlug(): Promise<string | null> {
    const [row] = await this.db
      .select({ slug: organization.slug })
      .from(organization)
      .where(eq(organization.id, this.ws))
    return row?.slug ?? null
  }

  // ── Services and work ───────────────────────────────────────────────

  services(): Promise<ServiceRow[]> {
    return this.db
      .select()
      .from(portfolioServices)
      .where(eq(portfolioServices.workspaceId, this.ws))
      .orderBy(asc(portfolioServices.position), asc(portfolioServices.id))
  }

  async countServices(): Promise<number> {
    const [row] = await this.db
      .select({ n: count() })
      .from(portfolioServices)
      .where(eq(portfolioServices.workspaceId, this.ws))
    return row?.n ?? 0
  }

  async insertService(
    values: ServiceValues & { title: string }
  ): Promise<ServiceRow> {
    const [row] = await this.db
      .insert(portfolioServices)
      .values({ ...values, workspaceId: this.ws })
      .returning()
    return row!
  }

  async updateService(
    id: string,
    values: ServiceValues
  ): Promise<ServiceRow | null> {
    const [row] = await this.db
      .update(portfolioServices)
      .set(values)
      .where(
        and(
          eq(portfolioServices.workspaceId, this.ws),
          eq(portfolioServices.id, id)
        )
      )
      .returning()
    return row ?? null
  }

  async deleteService(id: string): Promise<boolean> {
    const rows = await this.db
      .delete(portfolioServices)
      .where(
        and(
          eq(portfolioServices.workspaceId, this.ws),
          eq(portfolioServices.id, id)
        )
      )
      .returning({ id: portfolioServices.id })
    return rows.length > 0
  }

  work(): Promise<WorkRow[]> {
    return this.db
      .select()
      .from(portfolioWork)
      .where(eq(portfolioWork.workspaceId, this.ws))
      .orderBy(asc(portfolioWork.position), asc(portfolioWork.id))
  }

  async countWork(): Promise<number> {
    const [row] = await this.db
      .select({ n: count() })
      .from(portfolioWork)
      .where(eq(portfolioWork.workspaceId, this.ws))
    return row?.n ?? 0
  }

  async insertWork(values: WorkValues & { title: string }): Promise<WorkRow> {
    const [row] = await this.db
      .insert(portfolioWork)
      .values({ ...values, workspaceId: this.ws })
      .returning()
    return row!
  }

  async updateWork(id: string, values: WorkValues): Promise<WorkRow | null> {
    const [row] = await this.db
      .update(portfolioWork)
      .set(values)
      .where(
        and(eq(portfolioWork.workspaceId, this.ws), eq(portfolioWork.id, id))
      )
      .returning()
    return row ?? null
  }

  async deleteWork(id: string): Promise<boolean> {
    const rows = await this.db
      .delete(portfolioWork)
      .where(
        and(eq(portfolioWork.workspaceId, this.ws), eq(portfolioWork.id, id))
      )
      .returning({ id: portfolioWork.id })
    return rows.length > 0
  }

  async projectInWorkspace(projectId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.workspaceId, this.ws), eq(projects.id, projectId)))
    return Boolean(row)
  }

  // ── Snapshot ────────────────────────────────────────────────────────

  async snapshot(): Promise<SnapshotRow | null> {
    const [row] = await this.db
      .select()
      .from(portfolioSnapshots)
      .where(eq(portfolioSnapshots.workspaceId, this.ws))
    return row ?? null
  }

  async saveSnapshot(
    values: Omit<SnapshotRow, "workspaceId">
  ): Promise<SnapshotRow> {
    const [row] = await this.db
      .insert(portfolioSnapshots)
      .values({ ...values, workspaceId: this.ws })
      .onConflictDoUpdate({
        target: portfolioSnapshots.workspaceId,
        set: values,
      })
      .returning()
    return row!
  }

  // ── Yearly recap ────────────────────────────────────────────────────

  async recap(year: number): Promise<RecapRow | null> {
    const [row] = await this.db
      .select()
      .from(portfolioYearRecaps)
      .where(
        and(
          eq(portfolioYearRecaps.workspaceId, this.ws),
          eq(portfolioYearRecaps.year, year)
        )
      )
    return row ?? null
  }

  /** Saves the recap's figures; keeps when it was emailed. */
  async saveRecap(
    values: Omit<RecapRow, "workspaceId" | "emailedAt">
  ): Promise<RecapRow> {
    const [row] = await this.db
      .insert(portfolioYearRecaps)
      .values({ ...values, workspaceId: this.ws })
      .onConflictDoUpdate({
        target: [portfolioYearRecaps.workspaceId, portfolioYearRecaps.year],
        set: values,
      })
      .returning()
    return row!
  }

  /** Claims the recap email for `year`: true only for the first caller. */
  async claimRecapEmail(year: number): Promise<boolean> {
    const rows = await this.db
      .update(portfolioYearRecaps)
      .set({ emailedAt: new Date() })
      .where(
        and(
          eq(portfolioYearRecaps.workspaceId, this.ws),
          eq(portfolioYearRecaps.year, year),
          isNull(portfolioYearRecaps.emailedAt)
        )
      )
      .returning({ year: portfolioYearRecaps.year })
    return rows.length > 0
  }

  /**
   * What happened in the workspace, as counts only: paid invoices and the
   * clients they're for, how many were paid by their due date, the months
   * they were paid in, and finished tracked time. "Paid" is the same test
   * as the invoice list (issued, paid and credited at least the total).
   *
   * With `from` and/or `to` (to exclusive), only what happened then: an
   * invoice by the day it was paid in full, time by when it started, a
   * testimonial by when it was approved. The recap and ranking count a
   * calendar year this way.
   */
  async activity(
    range: { from?: Date; to?: Date } = {}
  ): Promise<PortfolioActivity> {
    const paidOn = sql`coalesce(p.last_paid, i.issue_date)`
    const inRange = sql.join(
      [
        range.from
          ? sql`and ${paidOn} >= ${range.from.toISOString().slice(0, 10)}::date`
          : sql``,
        range.to
          ? sql`and ${paidOn} < ${range.to.toISOString().slice(0, 10)}::date`
          : sql``,
      ],
      sql` `
    )
    const paid = await this.db.execute<{
      paid_invoices: number
      paid_clients: number
      on_time: number
      paid_months: number
      months: string[] | null
    }>(sql`
      select
        count(*)::int as paid_invoices,
        count(distinct i.client_id)::int as paid_clients,
        count(*) filter (
          where i.due_date is null or p.last_paid <= i.due_date
        )::int as on_time,
        count(distinct to_char(coalesce(p.last_paid, i.issue_date), 'YYYY-MM'))::int as paid_months,
        array_agg(distinct to_char(coalesce(p.last_paid, i.issue_date), 'YYYY-MM')) as months
      from ${invoices} i
      left join lateral (
        select max(pay.paid_on) as last_paid
        from payments pay
        where pay.invoice_id = i.id and pay.status = 'completed'
      ) p on true
      where i.workspace_id = ${this.ws}
        and i.status = 'issued'
        and i.total > 0
        and (i.amount_paid + i.amount_credited) >= i.total
        ${inRange}
    `)
    const [time] = await this.db
      .select({ seconds: sum(timeEntries.durationSeconds) })
      .from(timeEntries)
      .where(
        and(
          eq(timeEntries.workspaceId, this.ws),
          isNotNull(timeEntries.durationSeconds),
          range.from ? gte(timeEntries.startedAt, range.from) : undefined,
          range.to ? lt(timeEntries.startedAt, range.to) : undefined
        )
      )
    const [approved] = await this.db
      .select({ n: count() })
      .from(portfolioTestimonials)
      .where(
        and(
          eq(portfolioTestimonials.workspaceId, this.ws),
          eq(portfolioTestimonials.status, "approved"),
          range.from
            ? gte(portfolioTestimonials.approvedAt, range.from)
            : undefined,
          range.to ? lt(portfolioTestimonials.approvedAt, range.to) : undefined
        )
      )
    const [org] = await this.db
      .select({ createdAt: organization.createdAt })
      .from(organization)
      .where(eq(organization.id, this.ws))
    const row = paid.rows[0]
    return {
      paidInvoices: row?.paid_invoices ?? 0,
      paidClients: row?.paid_clients ?? 0,
      onTimeInvoices: row?.on_time ?? 0,
      paidMonths: row?.paid_months ?? 0,
      bestStreak: longestMonthlyRun(row?.months ?? []),
      approvedTestimonials: approved?.n ?? 0,
      trackedSeconds: Number(time?.seconds ?? 0),
      since: (org?.createdAt ?? new Date()).toISOString(),
    }
  }
}
