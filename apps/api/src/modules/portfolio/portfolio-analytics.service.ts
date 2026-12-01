import { createHash } from "node:crypto"

import { Inject, Injectable, Logger } from "@nestjs/common"
import type { PageEvent, PortfolioAnalytics } from "@workspace/contracts"
import type { Redis } from "ioredis"

import { RequestContext } from "../../common/context/request-context.js"
import { InjectRedis } from "../../core/cache/redis.module.js"
import { ENV, type Env } from "../../core/config/env.js"
import {
  PortfolioAnalyticsRepository,
  type StatCounter,
} from "./portfolio-analytics.repository.js"
import { PortfolioRepository } from "./portfolio.repository.js"

type Meta = { ip?: string; userAgent?: string }

/** Crawlers, link unfurlers and scripts: not visitors. */
const BOT =
  /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|headless|lighthouse|curl|wget|python|okhttp|httpclient|axios|node-fetch/i

const dayOf = (d: Date) => d.toISOString().slice(0, 10)

/**
 * Cookie-free page analytics (ADR-0023). The public page sends a beacon;
 * only counts per day are stored. A visitor is told apart from another by a
 * hash of IP and browser, salted per day and kept in Redis for that day
 * only, so it can't be linked across days or to anything else.
 */
@Injectable()
export class PortfolioAnalyticsService {
  private readonly logger = new Logger(PortfolioAnalyticsService.name)

  constructor(
    private readonly repo: PortfolioAnalyticsRepository,
    private readonly pages: PortfolioRepository,
    private readonly ctx: RequestContext,
    @InjectRedis() private readonly redis: Redis,
    @Inject(ENV) private readonly env: Env
  ) {}

  /** A beacon from the public page. Never fails the visitor. */
  async record(handle: string, event: PageEvent, meta: Meta, now = new Date()) {
    if (!meta.userAgent || BOT.test(meta.userAgent)) return
    const page = await this.pages.publishedByHandle(handle)
    if (!page) return
    this.ctx.set({ workspaceId: page.workspaceId })
    const day = dayOf(now)
    try {
      if (event.kind === "hire_open") {
        await this.repo.bump(day, ["hireOpens"])
        return
      }
      const counters: StatCounter[] = ["views"]
      if (await this.firstVisitToday(page.workspaceId, day, meta))
        counters.push("visitors")
      await this.repo.bump(day, counters)
    } catch (err) {
      this.logger.warn({ err }, "Couldn't count a portfolio visit")
    }
  }

  /** Adds a kept Hire me request to today's counts (scoped already). */
  async countHireRequest(now = new Date()) {
    try {
      await this.repo.bump(dayOf(now), ["hireRequests"])
    } catch (err) {
      this.logger.warn({ err }, "Couldn't count a Hire me request")
    }
  }

  private async firstVisitToday(workspaceId: string, day: string, m: Meta) {
    const visitor = createHash("sha256")
      .update(
        `${this.env.BETTER_AUTH_SECRET}:${day}:${m.ip ?? ""}:${m.userAgent ?? ""}`
      )
      .digest("base64url")
    const key = `portfolio:visitors:${workspaceId}:${day}`
    const added = await this.redis.sadd(key, visitor)
    if (added) await this.redis.expire(key, 2 * 24 * 3600)
    return added === 1
  }

  /** The owner's last `days` days, every day included, oldest first. */
  async analytics(days: number, now = new Date()): Promise<PortfolioAnalytics> {
    const end = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
    )
    const start = new Date(end.getTime() - days * 24 * 3600_000)
    const rows = await this.repo.range(dayOf(start), dayOf(end))
    const byDay = new Map(rows.map((r) => [r.day, r]))
    const series = Array.from({ length: days }, (_, i) => {
      const day = dayOf(new Date(start.getTime() + i * 24 * 3600_000))
      const r = byDay.get(day)
      return {
        day,
        views: r?.views ?? 0,
        visitors: r?.visitors ?? 0,
        hireOpens: r?.hireOpens ?? 0,
        hireRequests: r?.hireRequests ?? 0,
      }
    })
    const sum = (k: "views" | "visitors" | "hireOpens" | "hireRequests") =>
      series.reduce((n, d) => n + d[k], 0)
    return {
      days: series,
      totals: {
        views: sum("views"),
        visitors: sum("visitors"),
        hireOpens: sum("hireOpens"),
        hireRequests: sum("hireRequests"),
      },
    }
  }
}
