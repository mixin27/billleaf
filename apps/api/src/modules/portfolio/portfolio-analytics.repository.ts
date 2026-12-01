import { Injectable } from "@nestjs/common"
import { portfolioPageStats } from "@workspace/db"
import { and, asc, eq, gte, lt, sql } from "drizzle-orm"

import { RequestContext } from "../../common/context/request-context.js"
import { InjectDb, type Database } from "../../core/database/database.module.js"

export type StatCounter = "views" | "visitors" | "hireOpens" | "hireRequests"
export type StatsRow = typeof portfolioPageStats.$inferSelect

/** Daily page counts (ADR-0023), scoped to the request's workspace. */
@Injectable()
export class PortfolioAnalyticsRepository {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly ctx: RequestContext
  ) {}

  /** Adds one to a counter for `day` ("YYYY-MM-DD", UTC). */
  async bump(day: string, counters: readonly StatCounter[]) {
    if (!counters.length) return
    const ones = Object.fromEntries(counters.map((c) => [c, 1]))
    const set = Object.fromEntries(
      counters.map((c) => [c, sql`${portfolioPageStats[c]} + 1`])
    )
    await this.db
      .insert(portfolioPageStats)
      .values({ workspaceId: this.ctx.workspaceId, day, ...ones })
      .onConflictDoUpdate({
        target: [portfolioPageStats.workspaceId, portfolioPageStats.day],
        set,
      })
  }

  /** Days from `from` (inclusive) to `to` (exclusive) that have counts. */
  range(from: string, to: string): Promise<StatsRow[]> {
    return this.db
      .select()
      .from(portfolioPageStats)
      .where(
        and(
          eq(portfolioPageStats.workspaceId, this.ctx.workspaceId),
          gte(portfolioPageStats.day, from),
          lt(portfolioPageStats.day, to)
        )
      )
      .orderBy(asc(portfolioPageStats.day))
  }

  /** Drops days before `before` across every workspace (the daily job). */
  async prune(before: string) {
    await this.db
      .delete(portfolioPageStats)
      .where(lt(portfolioPageStats.day, before))
  }
}
