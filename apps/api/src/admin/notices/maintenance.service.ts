import { Injectable, Logger } from "@nestjs/common"
import type { Maintenance, SetMaintenanceInput } from "@workspace/contracts"
import { platformSettings } from "@workspace/db"
import { eq } from "drizzle-orm"
import type { Redis } from "ioredis"

import { RequestContext } from "../../common/context/request-context.js"
import { InjectRedis } from "../../core/cache/redis.module.js"
import { InjectDb, type Database } from "../../core/database/database.module.js"
import { AuditService } from "../../iam/audit/audit.service.js"

const KEY = "maintenance"
const REDIS_KEY = "billleaf:platform:maintenance"
/** Each API process re-reads the switch this often (every request checks it). */
const LOCAL_TTL_MS = 5_000

export const MAINTENANCE_OFF: Maintenance = {
  on: false,
  message: null,
  until: null,
}

/**
 * Maintenance mode: stored in `platform_settings`, mirrored in Valkey, and
 * held in memory for a few seconds so the per-request check is cheap.
 * Every API instance sees a change within LOCAL_TTL_MS.
 */
@Injectable()
export class MaintenanceService {
  private readonly logger = new Logger(MaintenanceService.name)
  private local: { value: Maintenance; at: number } | null = null

  constructor(
    @InjectDb() private readonly db: Database,
    @InjectRedis() private readonly redis: Redis,
    private readonly ctx: RequestContext,
    private readonly audit: AuditService
  ) {}

  /** The current switch. Fails open (off) if neither Valkey nor the DB answers. */
  async get(): Promise<Maintenance> {
    if (this.local && Date.now() - this.local.at < LOCAL_TTL_MS)
      return this.local.value
    let value = MAINTENANCE_OFF
    try {
      value = await this.read()
    } catch (err) {
      this.logger.warn({ err }, "Couldn't read maintenance mode")
      if (this.local) value = this.local.value
    }
    this.local = { value, at: Date.now() }
    return value
  }

  async set(input: SetMaintenanceInput): Promise<Maintenance> {
    const value: Maintenance = input.on
      ? { on: true, message: input.message ?? null, until: input.until ?? null }
      : MAINTENANCE_OFF
    await this.db
      .insert(platformSettings)
      .values({ key: KEY, value, updatedByUserId: this.ctx.userId })
      .onConflictDoUpdate({
        target: platformSettings.key,
        set: { value, updatedByUserId: this.ctx.userId },
      })
    await this.redis.set(REDIS_KEY, JSON.stringify(value))
    this.local = { value, at: Date.now() }
    await this.audit.record(
      value.on ? "platform.maintenance.on" : "platform.maintenance.off",
      {
        workspaceId: null,
        resourceType: "platform_setting",
        resourceId: KEY,
        metadata: { message: value.message, until: value.until },
      }
    )
    return value
  }

  private async read(): Promise<Maintenance> {
    const cached = await this.redis.get(REDIS_KEY)
    if (cached) return JSON.parse(cached) as Maintenance
    const [row] = await this.db
      .select({ value: platformSettings.value })
      .from(platformSettings)
      .where(eq(platformSettings.key, KEY))
    const value = (row?.value as Maintenance | undefined) ?? MAINTENANCE_OFF
    await this.redis.set(REDIS_KEY, JSON.stringify(value))
    return value
  }
}
