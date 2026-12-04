import { Injectable, Logger } from "@nestjs/common"
import { platformSettings } from "@workspace/db"
import { eq, inArray } from "drizzle-orm"
import type { Redis } from "ioredis"

import { RequestContext } from "../common/context/request-context.js"
import { InjectRedis } from "../core/cache/redis.module.js"
import { InjectDb, type Database } from "../core/database/database.module.js"

/** Each API process re-reads a setting this often (some are read per request). */
const LOCAL_TTL_MS = 5_000
const redisKey = (key: string) => `billleaf:platform:${key}`

/**
 * Platform-wide settings (maintenance mode, feature flag rules): stored in
 * `platform_settings`, mirrored in Valkey, and held in memory for a few
 * seconds so per-request reads are cheap. Every API instance sees a change
 * within LOCAL_TTL_MS.
 */
@Injectable()
export class PlatformSettingsService {
  private readonly logger = new Logger(PlatformSettingsService.name)
  private readonly local = new Map<string, { value: unknown; at: number }>()

  constructor(
    @InjectDb() private readonly db: Database,
    @InjectRedis() private readonly redis: Redis,
    private readonly ctx: RequestContext
  ) {}

  /**
   * The stored value, or null when none was saved. If neither Valkey nor
   * the database answers, the last value this process saw (else null).
   */
  async get<T>(key: string): Promise<T | null> {
    const hit = this.local.get(key)
    if (hit && Date.now() - hit.at < LOCAL_TTL_MS) return hit.value as T | null
    let value: unknown = hit?.value ?? null
    try {
      value = await this.read(key)
    } catch (err) {
      this.logger.warn({ err, key }, "Couldn't read a platform setting")
    }
    this.local.set(key, { value, at: Date.now() })
    return value as T | null
  }

  async set<T>(key: string, value: T): Promise<void> {
    const userId = this.ctx.optionalUserId
    await this.db
      .insert(platformSettings)
      .values({ key, value, updatedByUserId: userId })
      .onConflictDoUpdate({
        target: platformSettings.key,
        set: { value, updatedByUserId: userId },
      })
    await this.redis.set(redisKey(key), JSON.stringify(value))
    this.local.set(key, { value, at: Date.now() })
  }

  /** Rows as stored, straight from the database (admin pages). */
  async rows(keys: string[]) {
    if (!keys.length) return []
    return this.db
      .select()
      .from(platformSettings)
      .where(inArray(platformSettings.key, keys))
  }

  private async read(key: string): Promise<unknown> {
    const cached = await this.redis.get(redisKey(key))
    if (cached !== null) return JSON.parse(cached)
    const [row] = await this.db
      .select({ value: platformSettings.value })
      .from(platformSettings)
      .where(eq(platformSettings.key, key))
    const value = row?.value ?? null
    await this.redis.set(redisKey(key), JSON.stringify(value))
    return value
  }
}
