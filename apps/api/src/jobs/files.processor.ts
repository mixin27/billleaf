import { InjectQueue, Processor, WorkerHost } from "@nestjs/bullmq"
import { Logger, type OnApplicationBootstrap } from "@nestjs/common"
import type { Queue } from "bullmq"

import { QUEUES } from "../core/queue/queue.module.js"
import { ScannedFiles } from "../modules/files/scanned-files.service.js"

/** Daily: removes receipt-scan files nobody attached within a day (ADR-0028). */
@Processor(QUEUES.files)
export class FilesProcessor
  extends WorkerHost
  implements OnApplicationBootstrap
{
  private readonly logger = new Logger(FilesProcessor.name)

  constructor(
    @InjectQueue(QUEUES.files) private readonly queue: Queue,
    private readonly scanned: ScannedFiles
  ) {
    super()
  }

  async onApplicationBootstrap() {
    await this.queue.upsertJobScheduler(
      "unattached-scan-files",
      { pattern: "40 3 * * *" },
      { name: "sweep-scan-files", opts: { attempts: 1 } }
    )
  }

  async process() {
    const removed = await this.scanned.sweep()
    if (removed) this.logger.log(`Removed ${removed} unattached scan files`)
  }
}
