import { Injectable, NotFoundException } from "@nestjs/common"
import type {
  AdminPushDelivery,
  AdminPushDeliveryQuery,
  AdminPushDevice,
  AdminPushHealth,
  AdminPushTestResult,
  PushDeliveryStatus,
} from "@workspace/contracts"
import { pushDeliveries, pushDevices, user } from "@workspace/db"
import {
  and,
  count,
  desc,
  eq,
  gte,
  ilike,
  isNotNull,
  ne,
  sql,
  type SQL,
} from "drizzle-orm"

import { InjectDb, type Database } from "../../core/database/database.module.js"
import { AuditService } from "../../iam/audit/audit.service.js"
import { PushDeliveryService } from "../../modules/notifications/push-delivery.service.js"

const STATUSES: PushDeliveryStatus[] = [
  "accepted",
  "delivered",
  "refused",
  "gone",
  "failed",
]

/** Postgres `count(*) filter (where status = …)` per status. */
const statusColumns = () =>
  Object.fromEntries(
    STATUSES.map((s) => [
      s,
      sql<number>`count(*) filter (where ${pushDeliveries.status} = ${s})::int`,
    ])
  ) as Record<PushDeliveryStatus, SQL<number>>

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`)

/**
 * Push notifications for Billleaf staff (ADR-0031): how deliveries are
 * going, the log, a user's phones, a test push.
 */
@Injectable()
export class AdminPushService {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly audit: AuditService,
    private readonly delivery: PushDeliveryService
  ) {}

  async health(q: {
    days: number
    silent?: boolean
  }): Promise<AdminPushHealth> {
    const since = new Date()
    since.setUTCHours(0, 0, 0, 0)
    since.setUTCDate(since.getUTCDate() - (q.days - 1))
    const where = and(
      gte(pushDeliveries.createdAt, since),
      q.silent ? undefined : ne(pushDeliveries.source, "silent")
    )
    const day = sql<string>`to_char(${pushDeliveries.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`
    const [[totals], byPlatform, byDay, errors, devices] = await Promise.all([
      this.db
        .select({ total: count(), ...statusColumns() })
        .from(pushDeliveries)
        .where(where),
      this.db
        .select({
          platform: pushDeliveries.platform,
          total: count(),
          ...statusColumns(),
        })
        .from(pushDeliveries)
        .where(where)
        .groupBy(pushDeliveries.platform)
        .orderBy(pushDeliveries.platform),
      this.db
        .select({ day, total: count(), ...statusColumns() })
        .from(pushDeliveries)
        .where(where)
        .groupBy(sql`1`),
      this.db
        .select({
          error: pushDeliveries.error,
          count: count(),
          lastAt: sql<Date>`max(${pushDeliveries.createdAt})`,
        })
        .from(pushDeliveries)
        .where(and(where, isNotNull(pushDeliveries.error)))
        .groupBy(pushDeliveries.error)
        .orderBy(desc(count()))
        .limit(10),
      this.db
        .select({
          platform: pushDevices.platform,
          appVersion: pushDevices.appVersion,
          count: count(),
        })
        .from(pushDevices)
        .groupBy(pushDevices.platform, pushDevices.appVersion)
        .orderBy(desc(count())),
    ])
    const empty = () => ({
      total: 0,
      ...(Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<
        PushDeliveryStatus,
        number
      >),
    })
    const days = new Map(byDay.map((d) => [d.day, d]))
    return {
      days: q.days,
      totals: totals ?? empty(),
      byPlatform,
      byDay: Array.from({ length: q.days }, (_, i) => {
        const d = new Date(since)
        d.setUTCDate(d.getUTCDate() + i)
        const key = d.toISOString().slice(0, 10)
        const row = days.get(key)
        return { ...(row ?? empty()), day: key }
      }),
      errors: errors.map((e) => ({
        error: e.error ?? "",
        count: e.count,
        lastAt: new Date(e.lastAt).toISOString(),
      })),
      devices,
    }
  }

  async deliveries(
    q: AdminPushDeliveryQuery & { page: number; pageSize: number }
  ) {
    const where = and(
      q.status ? eq(pushDeliveries.status, q.status) : undefined,
      q.platform ? eq(pushDeliveries.platform, q.platform) : undefined,
      q.source ? eq(pushDeliveries.source, q.source) : undefined,
      q.user ? ilike(user.email, `%${escapeLike(q.user)}%`) : undefined
    )
    const [rows, [total]] = await Promise.all([
      this.db
        .select({ d: pushDeliveries, name: user.name, email: user.email })
        .from(pushDeliveries)
        .leftJoin(user, eq(user.id, pushDeliveries.userId))
        .where(where)
        .orderBy(desc(pushDeliveries.createdAt), desc(pushDeliveries.id))
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize),
      this.db
        .select({ n: count() })
        .from(pushDeliveries)
        .leftJoin(user, eq(user.id, pushDeliveries.userId))
        .where(where),
    ])
    return {
      items: rows.map(({ d, name, email }): AdminPushDelivery => ({
        id: d.id,
        createdAt: d.createdAt.toISOString(),
        receiptAt: d.receiptAt?.toISOString() ?? null,
        user:
          d.userId && email ? { id: d.userId, name: name ?? "", email } : null,
        deviceId: d.deviceId,
        platform: d.platform,
        source: d.source,
        pushType: d.pushType,
        status: d.status,
        error: d.error,
        message: d.message,
      })),
      total: total?.n ?? 0,
      page: q.page,
      pageSize: q.pageSize,
    }
  }

  async devices(userId: string): Promise<{ items: AdminPushDevice[] }> {
    const [exists] = await this.db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, userId))
    if (!exists) throw new NotFoundException("User not found")
    const rows = await this.db
      .select()
      .from(pushDevices)
      .where(eq(pushDevices.userId, userId))
      .orderBy(desc(pushDevices.lastSeenAt))
    const last = rows.length
      ? await this.db
          .selectDistinctOn([pushDeliveries.deviceId], {
            deviceId: pushDeliveries.deviceId,
            status: pushDeliveries.status,
            error: pushDeliveries.error,
            createdAt: pushDeliveries.createdAt,
          })
          .from(pushDeliveries)
          .where(
            and(
              eq(pushDeliveries.userId, userId),
              ne(pushDeliveries.source, "silent")
            )
          )
          .orderBy(pushDeliveries.deviceId, desc(pushDeliveries.createdAt))
      : []
    const byDevice = new Map(last.map((l) => [l.deviceId, l]))
    return {
      items: rows.map((d) => {
        const l = byDevice.get(d.id)
        return {
          id: d.id,
          platform: d.platform,
          deviceName: d.deviceName,
          appVersion: d.appVersion,
          createdAt: d.createdAt.toISOString(),
          lastSeenAt: d.lastSeenAt.toISOString(),
          lastDelivery: l
            ? {
                status: l.status,
                error: l.error,
                createdAt: l.createdAt.toISOString(),
              }
            : null,
        }
      }),
    }
  }

  /** Sends now (not queued) and answers with what Expo said. */
  async sendTest(deviceId: string): Promise<AdminPushTestResult> {
    const device = await this.device(deviceId)
    const ticket = await this.delivery.sendTest(device.token)
    const status = ticket.id
      ? "accepted"
      : ticket.error === "DeviceNotRegistered"
        ? "gone"
        : "refused"
    await this.record("admin.push_test", device, { status })
    return {
      status,
      ticketId: ticket.id ?? null,
      error: ticket.error ?? null,
    }
  }

  async remove(deviceId: string, reason: string) {
    const device = await this.device(deviceId)
    await this.db.delete(pushDevices).where(eq(pushDevices.id, deviceId))
    await this.record("admin.push_device_removed", device, { reason })
  }

  private async device(id: string) {
    const [d] = await this.db
      .select()
      .from(pushDevices)
      .where(eq(pushDevices.id, id))
    if (!d) throw new NotFoundException("Device not found")
    return d
  }

  private record(
    action: string,
    d: typeof pushDevices.$inferSelect,
    metadata: object
  ) {
    return this.audit.record(action, {
      workspaceId: null,
      resourceType: "push_device",
      resourceId: d.id,
      metadata: {
        userId: d.userId,
        platform: d.platform,
        deviceName: d.deviceName,
        ...metadata,
      },
    })
  }
}
