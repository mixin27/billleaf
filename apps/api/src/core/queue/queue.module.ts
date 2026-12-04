import { BullModule } from "@nestjs/bullmq"
import { Global, Module } from "@nestjs/common"

import { ConfigModule } from "../config/config.module.js"
import { ENV, type Env } from "../config/env.js"

export const QUEUES = {
  email: "email",
  recurring: "recurring",
  billing: "billing",
  /** Long-running data exports (ZIP with PDFs), emailed when ready. */
  exports: "exports",
  /** Outgoing webhook deliveries (retried with backoff) and log cleanup. */
  webhooks: "webhooks",
  /** Push notifications to the mobile app, and their delivery receipts. */
  push: "push",
  /** Daily public-portfolio snapshots (points, stage, badges, bands). */
  portfolio: "portfolio",
  /**
   * Admin broadcasts: planning a send, then one job per recipient, rate
   * limited. Separate from `email` so sign-in emails never wait behind it.
   */
  broadcasts: "broadcasts",
  /** Daily removal of receipt-scan files that were never attached (ADR-0028). */
  files: "files",
} as const

/**
 * BullMQ connection. Producers (API) and consumers (worker) both import this;
 * processors are only registered in `WorkerModule`.
 */
@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ENV],
      useFactory: (env: Env) => ({
        connection: { url: env.REDIS_URL, maxRetriesPerRequest: null },
        defaultJobOptions: {
          attempts: 5,
          backoff: { type: "exponential", delay: 5_000 },
          removeOnComplete: 1_000,
          removeOnFail: 5_000,
        },
      }),
    }),
    BullModule.registerQueue(
      { name: QUEUES.email },
      { name: QUEUES.recurring },
      { name: QUEUES.billing },
      { name: QUEUES.exports },
      { name: QUEUES.webhooks },
      { name: QUEUES.push },
      { name: QUEUES.portfolio },
      { name: QUEUES.broadcasts },
      { name: QUEUES.files }
    ),
  ],
  exports: [BullModule],
})
export class QueueModule {}
