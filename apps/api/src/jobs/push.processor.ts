import {
  InjectQueue,
  OnWorkerEvent,
  Processor,
  WorkerHost,
} from "@nestjs/bullmq"
import { Logger, type OnApplicationBootstrap } from "@nestjs/common"
import type { Job, Queue } from "bullmq"

import { QUEUES } from "../core/queue/queue.module.js"
import type { PushJob } from "../modules/notifications/notifications.service.js"
import { PushDeliveryService } from "../modules/notifications/push-delivery.service.js"
import type { SilentPushJob } from "../modules/realtime/realtime.service.js"

/**
 * Push notifications (`send`, retried by BullMQ if Expo can't be reached)
 * and, 15 minutes later, their delivery `receipts`. Daily, `prune` trims
 * the delivery log and the inbox (ADR-0031).
 */
@Processor(QUEUES.push, { concurrency: 5 })
export class PushProcessor
  extends WorkerHost
  implements OnApplicationBootstrap
{
  private readonly logger = new Logger(PushProcessor.name)

  constructor(
    private readonly delivery: PushDeliveryService,
    @InjectQueue(QUEUES.push) private readonly queue: Queue
  ) {
    super()
  }

  async onApplicationBootstrap() {
    await this.queue.upsertJobScheduler(
      "push-deliveries-prune",
      { pattern: "40 3 * * *" },
      { name: "prune", opts: { attempts: 1 } }
    )
  }

  async process(
    job: Job<PushJob | { tickets: { id: string; token: string }[] }>
  ) {
    if (job.name === "silent")
      return this.delivery.sendSilent(job.data as unknown as SilentPushJob)
    if (job.name === "prune") return this.delivery.prune()
    if (job.name === "receipts")
      return this.delivery.checkReceipts(
        (job.data as { tickets: { id: string; token: string }[] }).tickets
      )
    await this.delivery.send(job.data as PushJob)
  }

  /** Expo unreachable or refusing the access token: say so, every attempt. */
  @OnWorkerEvent("failed")
  onFailed(job: Job | undefined, err: Error) {
    this.logger.error(
      { err, job: job?.name, attempt: job?.attemptsMade },
      "Push job failed"
    )
  }
}
