import { InjectQueue } from "@nestjs/bullmq"
import { Injectable, Logger, type OnModuleDestroy } from "@nestjs/common"
import {
  type RealtimeEvent,
  TIMER_PUSH,
  type TimeEntry,
} from "@workspace/contracts"
import { pushDevices } from "@workspace/db"
import type { Queue } from "bullmq"
import { eq } from "drizzle-orm"
import type { Redis } from "ioredis"

import { InjectRedis } from "../../core/cache/redis.module.js"
import { InjectDb, type Database } from "../../core/database/database.module.js"
import { QUEUES } from "../../core/queue/queue.module.js"

/** Open streams one user may hold on one API instance (tabs, phones). */
export const MAX_STREAMS_PER_USER = 10

const channel = (userId: string) => `rt:u:${userId}`

/** A data-only push to a user's phones (no alert, no sound). */
export interface SilentPushJob {
  tokens: string[]
  data: Record<string, unknown>
}

/**
 * Live updates for a signed-in user (ADR-0025). `publish` sends an event
 * on the user's Valkey channel; every API instance holding a stream for
 * that user writes it out. One subscriber connection per instance serves
 * all its streams, and a channel is subscribed only while someone listens.
 */
@Injectable()
export class RealtimeService implements OnModuleDestroy {
  private readonly logger = new Logger(RealtimeService.name)
  private sub: Redis | null = null
  private readonly listeners = new Map<string, Set<(data: string) => void>>()
  /** How to end each open stream, so shutdown doesn't wait on them. */
  private readonly enders = new Set<() => void>()

  constructor(
    @InjectRedis() private readonly redis: Redis,
    @InjectDb() private readonly db: Database,
    @InjectQueue(QUEUES.push) private readonly push: Queue
  ) {}

  /** Never throws: a live update is a nicety, the change already happened. */
  async publish(userId: string, event: RealtimeEvent) {
    try {
      await this.redis.publish(channel(userId), JSON.stringify(event))
    } catch (err) {
      this.logger.warn({ err }, "Couldn't publish a live update")
    }
  }

  /**
   * The user's timer changed: tell their open apps (the stream), and their
   * other phones with a silent push so the timer notification follows even
   * when the app isn't open. `except` is the push token of the phone that
   * made the change.
   */
  async timerChanged(
    userId: string,
    workspaceId: string,
    running: TimeEntry | null,
    except: string | null
  ) {
    await this.publish(userId, { type: "timer", workspaceId, running })
    try {
      const rows = await this.db
        .select({ token: pushDevices.token })
        .from(pushDevices)
        .where(eq(pushDevices.userId, userId))
      const tokens = rows.map((r) => r.token).filter((t) => t !== except)
      if (!tokens.length) return
      const job: SilentPushJob = {
        tokens,
        data: {
          type: TIMER_PUSH,
          workspaceId,
          runningId: running?.id ?? null,
        },
      }
      await this.push.add("silent", job, {
        attempts: 2,
        removeOnComplete: 100,
        removeOnFail: 100,
      })
    } catch (err) {
      this.logger.warn({ err }, "Couldn't queue the timer push")
    }
  }

  /**
   * Start receiving a user's events. Returns how to stop, or null when the
   * user already has MAX_STREAMS_PER_USER streams here.
   */
  async listen(
    userId: string,
    send: (data: string) => void,
    end: () => void = () => undefined
  ): Promise<(() => void) | null> {
    let set = this.listeners.get(userId)
    if (set && set.size >= MAX_STREAMS_PER_USER) return null
    if (!set) {
      set = new Set()
      this.listeners.set(userId, set)
      await this.subscriber().subscribe(channel(userId))
    }
    set.add(send)
    this.enders.add(end)
    const mine = set
    return () => {
      this.enders.delete(end)
      mine.delete(send)
      if (mine.size || this.listeners.get(userId) !== mine) return
      this.listeners.delete(userId)
      void this.subscriber()
        .unsubscribe(channel(userId))
        .catch(() => undefined)
    }
  }

  /** How many streams are open on this instance (for tests and logs). */
  get openStreams() {
    let n = 0
    for (const s of this.listeners.values()) n += s.size
    return n
  }

  private subscriber(): Redis {
    if (!this.sub) {
      // A subscribing connection can't run other commands: its own one.
      this.sub = this.redis.duplicate()
      this.sub.on("message", (ch: string, msg: string) => {
        const userId = ch.slice("rt:u:".length)
        for (const send of this.listeners.get(userId) ?? []) send(msg)
      })
      this.sub.on("error", (err) =>
        this.logger.warn({ err }, "Live update subscriber error")
      )
    }
    return this.sub
  }

  async onModuleDestroy() {
    for (const end of [...this.enders]) end()
    await this.sub?.quit().catch(() => undefined)
  }
}
