import { InjectQueue, Processor, WorkerHost } from "@nestjs/bullmq"
import { Inject } from "@nestjs/common"
import type { Job, Queue } from "bullmq"

import {
  BroadcastDelivery,
  type DeliverJob,
  enqueueDeliveries,
  type PlanJob,
} from "../admin/broadcasts/broadcast-delivery.js"
import { ENV, type Env } from "../core/config/env.js"
import { InjectDb, type Database } from "../core/database/database.module.js"
import { QUEUES } from "../core/queue/queue.module.js"
import { createSendMail } from "../mail/transport.js"

// The limiter is fixed when the worker starts, so it's read from the
// environment here (validated as BROADCAST_RATE_PER_SECOND in env.ts).
const RATE = Number(process.env.BROADCAST_RATE_PER_SECOND) || 2

/**
 * Admin broadcasts: `plan` writes the recipients and queues one `deliver`
 * per person; `deliver` sends one email. One at a time, at most RATE a
 * second, to stay under the email provider's limit.
 */
@Processor(QUEUES.broadcasts, {
  concurrency: 1,
  limiter: { max: RATE, duration: 1_000 },
})
export class BroadcastProcessor extends WorkerHost {
  private readonly delivery: BroadcastDelivery

  constructor(
    @InjectDb() db: Database,
    @Inject(ENV) env: Env,
    @InjectQueue(QUEUES.broadcasts) private readonly queue: Queue
  ) {
    super()
    this.delivery = new BroadcastDelivery(db, env, createSendMail(env))
  }

  async process(job: Job<PlanJob | DeliverJob>) {
    if (job.name === "plan") {
      const rows = await this.delivery.plan(job.data as PlanJob)
      await enqueueDeliveries(this.queue, rows)
      return { recipients: rows.length }
    }
    const final = job.attemptsMade + 1 >= (job.opts.attempts ?? 1)
    await this.delivery.deliver((job.data as DeliverJob).recipientId, final)
  }
}
