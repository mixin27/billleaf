import { InjectQueue, Processor, WorkerHost } from "@nestjs/bullmq"
import { Logger, type OnApplicationBootstrap } from "@nestjs/common"
import type { Job, Queue } from "bullmq"
import { ClsService } from "nestjs-cls"

import type { RequestContextStore } from "../common/context/request-context.js"
import { QUEUES } from "../core/queue/queue.module.js"
import { PortfolioRepository } from "../modules/portfolio/portfolio.repository.js"
import { PortfolioAnalyticsRepository } from "../modules/portfolio/portfolio-analytics.repository.js"
import { PortfolioService } from "../modules/portfolio/portfolio.service.js"

/**
 * Daily: recompute every published portfolio's snapshot (points, stage,
 * badges, stat bands), each in its own workspace context. The public page
 * reads only these snapshots (ADR-0021). Then prune old page analytics.
 */
@Processor(QUEUES.portfolio, { concurrency: 1 })
export class PortfolioProcessor
  extends WorkerHost
  implements OnApplicationBootstrap
{
  private readonly logger = new Logger(PortfolioProcessor.name)

  constructor(
    @InjectQueue(QUEUES.portfolio) private readonly queue: Queue,
    private readonly cls: ClsService<RequestContextStore>,
    private readonly repo: PortfolioRepository,
    private readonly portfolio: PortfolioService,
    private readonly stats: PortfolioAnalyticsRepository
  ) {
    super()
  }

  async onApplicationBootstrap() {
    await this.queue.upsertJobScheduler(
      "portfolio-snapshots",
      { pattern: "20 3 * * *" },
      { name: "snapshots", opts: { attempts: 1 } }
    )
    // Last year's recap, emailed to owners of published pages on 1 January.
    await this.queue.upsertJobScheduler(
      "portfolio-recap-email",
      { pattern: "0 9 1 1 *", tz: "UTC" },
      { name: "recap-email", opts: { attempts: 1 } }
    )
  }

  async process(job: Job) {
    if (job.name === "recap-email") return this.recapEmails()
    return this.snapshots()
  }

  /** Every published page, each in its own workspace context. */
  private async eachPublished(
    label: string,
    work: () => Promise<unknown>
  ): Promise<{ published: number; done: number }> {
    const workspaces = await this.repo.publishedWorkspaces()
    let done = 0
    for (const workspaceId of workspaces) {
      await this.cls.run(async () => {
        this.cls.set("workspaceId", workspaceId)
        try {
          await work()
          done++
        } catch (err) {
          this.logger.error({ err, workspaceId }, `Portfolio ${label} failed`)
        }
      })
    }
    return { published: workspaces.length, done }
  }

  private async recapEmails() {
    const year = new Date().getUTCFullYear() - 1
    return this.eachPublished("recap email", () =>
      this.portfolio.emailRecap(year)
    )
  }

  private async snapshots() {
    // In season, computeSnapshot also refreshes the yearly recap.
    const result = await this.eachPublished("snapshot", () =>
      this.portfolio.computeSnapshot()
    )
    // Then the opt-in ranking, from this year's points (ADR-0024).
    try {
      await this.portfolio.rankAll()
    } catch (err) {
      this.logger.error({ err }, "Portfolio ranking failed")
    }
    // Page analytics keep about 13 months (ADR-0023).
    await this.stats.prune(
      new Date(Date.now() - 400 * 24 * 3600_000).toISOString().slice(0, 10)
    )
    return result
  }
}
