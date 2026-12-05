import { InjectQueue } from "@nestjs/bullmq"
import { Inject, Injectable, Logger } from "@nestjs/common"
import type { Queue } from "bullmq"

import { QUEUES } from "../../core/queue/queue.module.js"
import {
  NotificationsRepository,
  type DeviceRef,
} from "./notifications.repository.js"
import {
  INBOX_DAYS,
  type PushJob,
  type PushSource,
} from "./notifications.service.js"
import type { SilentPushJob } from "../realtime/realtime.service.js"
import {
  PUSH_PROVIDER,
  type PushMessage,
  type PushProvider,
  type PushTicket,
} from "./push.provider.js"

/** Expo's receipts are ready after a few minutes; check after 15. */
export const RECEIPT_DELAY_MS = 15 * 60_000

const GONE = "DeviceNotRegistered"
/** Deliveries are kept this long (Admin → Notifications). */
export const DELIVERY_LOG_DAYS = 30

/** What the delivery log records about a batch of messages. */
type Meta = { source: PushSource; pushType?: string; broadcastId?: string }

/**
 * The worker side of push: send a queued push to its tokens, then check
 * the delivery receipts later and forget tokens whose app is gone.
 */
@Injectable()
export class PushDeliveryService {
  private readonly logger = new Logger(PushDeliveryService.name)

  constructor(
    @Inject(PUSH_PROVIDER) private readonly provider: PushProvider,
    private readonly repo: NotificationsRepository,
    @InjectQueue(QUEUES.push) private readonly queue: Queue
  ) {}

  async send(job: PushJob): Promise<PushTicket[]> {
    return this.deliver(
      job.tokens.map((to) => ({
        to,
        title: job.title,
        body: job.body,
        data: job.notificationIds?.[to]
          ? { ...job.data, notificationId: job.notificationIds[to] }
          : job.data,
      })),
      {
        source: job.source ?? "activity",
        pushType: job.type,
        broadcastId: job.broadcastId,
      }
    )
  }

  /** A platform admin checking one phone: sent now, not queued. */
  async sendTest(token: string): Promise<PushTicket> {
    const [ticket] = await this.deliver(
      [
        {
          to: token,
          title: "Test from Billleaf",
          body: "Push notifications reach this phone.",
          data: { type: "test" },
        },
      ],
      { source: "test" }
    )
    return ticket!
  }

  /** A data-only push (the timer moved on another device, ADR-0025). */
  async sendSilent(job: SilentPushJob): Promise<PushTicket[]> {
    return this.deliver(
      job.tokens.map((to) => ({
        to,
        title: "",
        body: "",
        data: job.data,
        silent: true,
      })),
      {
        source: "silent",
        pushType: typeof job.data.type === "string" ? job.data.type : undefined,
      }
    )
  }

  private async deliver(
    messages: PushMessage[],
    meta: Meta
  ): Promise<PushTicket[]> {
    const devices = await this.repo
      .devicesByToken(messages.map((m) => m.to))
      .catch((err: unknown) => {
        this.logger.warn({ err }, "Couldn't look up push devices")
        return new Map<string, DeviceRef>()
      })
    const tickets = await this.provider.send(messages)
    await this.record(tickets, devices, meta)
    const gone = tickets.filter((t) => t.error === GONE).map((t) => t.token)
    const removed = await this.repo.deleteTokens(gone)
    if (removed) this.logger.log(`Removed ${removed} unregistered push tokens`)
    const other = tickets.filter((t) => t.error && t.error !== GONE)
    if (other.length)
      this.logger.warn(
        { errors: other.map((t) => t.error) },
        "Some push notifications were refused"
      )
    const pending = tickets.filter((t) => t.id)
    this.logger.log(
      { accepted: pending.length, gone: gone.length, refused: other.length },
      `Sent ${messages.length} push notification(s)`
    )
    if (pending.length)
      await this.queue.add(
        "receipts",
        { tickets: pending.map((t) => ({ id: t.id!, token: t.token })) },
        { delay: RECEIPT_DELAY_MS, attempts: 3 }
      )
    return tickets
  }

  /** The log never stops a push: a failure to write it is only logged. */
  private async record(
    tickets: PushTicket[],
    devices: Map<string, DeviceRef>,
    meta: Meta
  ) {
    try {
      await this.repo.recordDeliveries(
        tickets.map((t) => {
          const d = devices.get(t.token)
          return {
            userId: d?.userId ?? null,
            deviceId: d?.id ?? null,
            platform: d?.platform ?? null,
            source: meta.source,
            pushType: meta.pushType ?? null,
            broadcastId: meta.broadcastId ?? null,
            ticketId: t.id ?? null,
            status: t.id ? "accepted" : t.error === GONE ? "gone" : "refused",
            error: t.id ? null : (t.error ?? null),
          }
        })
      )
    } catch (err) {
      this.logger.warn({ err }, "Couldn't record push deliveries")
    }
  }

  /** The daily clean-up: the delivery log (30 days) and the inbox (90). */
  async prune(now = new Date()) {
    const day = 86_400_000
    const removed = await this.repo.pruneDeliveries(
      new Date(now.getTime() - DELIVERY_LOG_DAYS * day)
    )
    const read = await this.repo.pruneNotifications(
      new Date(now.getTime() - INBOX_DAYS * day)
    )
    if (removed || read)
      this.logger.log(
        `Pruned ${removed} push deliveries and ${read} inbox notifications`
      )
    return removed + read
  }

  /**
   * Record how each push ended, and forget tokens Expo couldn't deliver to
   * because the app is gone.
   */
  async checkReceipts(tickets: { id: string; token: string }[]) {
    const receipts = await this.provider.receipts(tickets.map((t) => t.id))
    try {
      await this.repo.recordReceipts(
        tickets
          .filter((t) => receipts[t.id])
          .map((t) => {
            const r = receipts[t.id]!
            return {
              ticketId: t.id,
              status: !r.error
                ? ("delivered" as const)
                : r.error === GONE
                  ? ("gone" as const)
                  : ("failed" as const),
              error: r.error,
              message: r.message,
            }
          })
      )
    } catch (err) {
      this.logger.warn({ err }, "Couldn't record push receipts")
    }
    const gone = tickets
      .filter((t) => receipts[t.id]?.error === GONE)
      .map((t) => t.token)
    const removed = await this.repo.deleteTokens(gone)
    if (removed) this.logger.log(`Removed ${removed} unregistered push tokens`)
    // Apple or Google refused them: usually the Expo project's credentials
    // (FCM V1 key, APNs key), which only show up here.
    const failed = Object.values(receipts).filter(
      (r) => r.error && r.error !== GONE
    )
    if (failed.length)
      this.logger.warn(
        { errors: failed.map((r) => ({ error: r.error, message: r.message })) },
        `${failed.length} push notification(s) weren't delivered`
      )
  }
}
