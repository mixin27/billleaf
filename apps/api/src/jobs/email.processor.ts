import { Processor, WorkerHost } from "@nestjs/bullmq"
import { Inject, Logger } from "@nestjs/common"
import type { EmailMessage } from "@workspace/emails"
import type { Job } from "bullmq"

import { ENV, type Env } from "../core/config/env.js"
import { QUEUES } from "../core/queue/queue.module.js"
import { createSendMail, type SendMail } from "../mail/transport.js"

@Processor(QUEUES.email)
export class EmailProcessor extends WorkerHost {
  private readonly logger = new Logger(EmailProcessor.name)
  private readonly sendMail: SendMail

  constructor(@Inject(ENV) env: Env) {
    super()
    this.sendMail = createSendMail(env)
  }

  async process(job: Job<EmailMessage>) {
    await this.sendMail(job.data)
    this.logger.log(`Sent "${job.data.subject}" to ${job.data.to}`)
  }
}
