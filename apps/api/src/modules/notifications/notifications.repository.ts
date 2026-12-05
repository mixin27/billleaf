import { Injectable } from "@nestjs/common"
import {
  member,
  memberRoles,
  notifications,
  notificationSettings,
  organization,
  pushDeliveries,
  pushDevices,
  rolePermissions,
  roles,
} from "@workspace/db"
import type { RegisterPushDeviceInput } from "@workspace/contracts"
import {
  and,
  count,
  desc,
  eq,
  exists,
  inArray,
  isNull,
  lt,
  ne,
  notExists,
  or,
  sql,
} from "drizzle-orm"

import { InjectDb, type Database } from "../../core/database/database.module.js"

export type DeviceRef = {
  token: string
  id: string
  userId: string
  platform: "ios" | "android"
}

@Injectable()
export class NotificationsRepository {
  constructor(@InjectDb() private readonly db: Database) {}

  /**
   * The workspace's members who should hear about `type`: those who hold
   * `permission` (owners and locked roles hold everything), minus
   * `excludeUserId` and anyone who turned `type` off. With or without a
   * phone: the inbox reaches them all.
   */
  async audience(opts: {
    workspaceId: string
    permission: string
    type: string
    excludeUserId: string | null
    /** Only this member (it's about their own work): no permission check. */
    memberId?: string
  }): Promise<string[]> {
    const grants = this.db
      .select({ one: sql`1` })
      .from(memberRoles)
      .innerJoin(roles, eq(roles.id, memberRoles.roleId))
      .leftJoin(
        rolePermissions,
        and(
          eq(rolePermissions.roleId, roles.id),
          eq(rolePermissions.permissionKey, opts.permission)
        )
      )
      .where(
        and(
          eq(memberRoles.memberId, member.id),
          or(
            eq(roles.isLocked, true),
            sql`${rolePermissions.roleId} is not null`
          )
        )
      )
    const turnedOff = this.db
      .select({ one: sql`1` })
      .from(notificationSettings)
      .where(
        and(
          eq(notificationSettings.userId, member.userId),
          eq(notificationSettings.type, opts.type),
          eq(notificationSettings.enabled, false)
        )
      )
    const rows = await this.db
      .selectDistinct({ userId: member.userId })
      .from(member)
      .where(
        and(
          eq(member.organizationId, opts.workspaceId),
          opts.memberId
            ? eq(member.id, opts.memberId)
            : or(eq(member.role, "owner"), exists(grants)),
          notExists(turnedOff),
          opts.excludeUserId ? ne(member.userId, opts.excludeUserId) : undefined
        )
      )
    return rows.map((r) => r.userId)
  }

  /** These users' push tokens. */
  async tokensFor(userIds: string[]) {
    if (!userIds.length) return []
    return this.db
      .select({ userId: pushDevices.userId, token: pushDevices.token })
      .from(pushDevices)
      .where(inArray(pushDevices.userId, userIds))
  }

  // ── Inbox ───────────────────────────────────────────

  async insertNotifications(rows: (typeof notifications.$inferInsert)[]) {
    if (!rows.length) return []
    return this.db
      .insert(notifications)
      .values(rows)
      .returning({ id: notifications.id, userId: notifications.userId })
  }

  /** Newest first; `before` is the last row of the previous page. */
  async inbox(
    userId: string,
    opts: {
      before?: { createdAt: Date; id: string }
      unread?: boolean
      limit: number
    }
  ) {
    return this.db
      .select({
        n: notifications,
        ws: {
          id: organization.id,
          slug: organization.slug,
          name: organization.name,
        },
      })
      .from(notifications)
      .leftJoin(organization, eq(organization.id, notifications.workspaceId))
      .where(
        and(
          eq(notifications.userId, userId),
          opts.unread ? isNull(notifications.readAt) : undefined,
          opts.before
            ? sql`(${notifications.createdAt}, ${notifications.id}) < (${opts.before.createdAt.toISOString()}::timestamptz, ${opts.before.id}::uuid)`
            : undefined
        )
      )
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(opts.limit)
  }

  async unreadCount(userId: string) {
    const [row] = await this.db
      .select({ n: count() })
      .from(notifications)
      .where(
        and(eq(notifications.userId, userId), isNull(notifications.readAt))
      )
    return row?.n ?? 0
  }

  /** Unread counts for several users at once (after a notify). */
  async unreadCounts(userIds: string[]) {
    if (!userIds.length) return new Map<string, number>()
    const rows = await this.db
      .select({ userId: notifications.userId, n: count() })
      .from(notifications)
      .where(
        and(
          inArray(notifications.userId, userIds),
          isNull(notifications.readAt)
        )
      )
      .groupBy(notifications.userId)
    return new Map(rows.map((r) => [r.userId, r.n]))
  }

  /** Marks your own notification read; false when it isn't yours. */
  async markRead(userId: string, id: string) {
    const rows = await this.db
      .update(notifications)
      .set({ readAt: sql`coalesce(${notifications.readAt}, now())` })
      .where(and(eq(notifications.userId, userId), eq(notifications.id, id)))
      .returning({ id: notifications.id })
    return rows.length > 0
  }

  async markAllRead(userId: string) {
    const rows = await this.db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(
        and(eq(notifications.userId, userId), isNull(notifications.readAt))
      )
      .returning({ id: notifications.id })
    return rows.length
  }

  async pruneNotifications(before: Date) {
    const gone = await this.db
      .delete(notifications)
      .where(lt(notifications.createdAt, before))
      .returning({ id: notifications.id })
    return gone.length
  }

  /** Bind a token to this user (a phone signed in again, maybe as someone else). */
  async upsertDevice(userId: string, input: RegisterPushDeviceInput) {
    const values = {
      userId,
      platform: input.platform,
      deviceName: input.deviceName ?? null,
      appVersion: input.appVersion ?? null,
      lastSeenAt: new Date(),
    }
    await this.db
      .insert(pushDevices)
      .values({ token: input.token, ...values })
      .onConflictDoUpdate({ target: pushDevices.token, set: values })
  }

  async deleteDevice(userId: string, token: string) {
    await this.db
      .delete(pushDevices)
      .where(and(eq(pushDevices.userId, userId), eq(pushDevices.token, token)))
  }

  /** Tokens Expo says no longer exist (worker; any user). */
  async deleteTokens(tokens: string[]) {
    if (!tokens.length) return 0
    const gone = await this.db
      .delete(pushDevices)
      .where(inArray(pushDevices.token, tokens))
      .returning({ id: pushDevices.id })
    return gone.length
  }

  /** Who each token belongs to, for the delivery log. */
  async devicesByToken(tokens: string[]) {
    if (!tokens.length) return new Map<string, DeviceRef>()
    const rows = await this.db
      .select({
        token: pushDevices.token,
        id: pushDevices.id,
        userId: pushDevices.userId,
        platform: pushDevices.platform,
      })
      .from(pushDevices)
      .where(inArray(pushDevices.token, tokens))
    return new Map(rows.map((r) => [r.token, r]))
  }

  async recordDeliveries(rows: (typeof pushDeliveries.$inferInsert)[]) {
    if (rows.length) await this.db.insert(pushDeliveries).values(rows)
  }

  /** Receipts: delivered, or failed / gone with Expo's reason. */
  async recordReceipts(
    results: {
      ticketId: string
      status: "delivered" | "failed" | "gone"
      error?: string | null
      message?: string | null
    }[]
  ) {
    const now = new Date()
    const delivered = results
      .filter((r) => r.status === "delivered")
      .map((r) => r.ticketId)
    if (delivered.length)
      await this.db
        .update(pushDeliveries)
        .set({ status: "delivered", receiptAt: now })
        .where(inArray(pushDeliveries.ticketId, delivered))
    for (const r of results.filter((x) => x.status !== "delivered"))
      await this.db
        .update(pushDeliveries)
        .set({
          status: r.status,
          error: r.error ?? null,
          message: r.message ?? null,
          receiptAt: now,
        })
        .where(eq(pushDeliveries.ticketId, r.ticketId))
  }

  /** The log keeps 30 days. */
  async pruneDeliveries(before: Date) {
    const gone = await this.db
      .delete(pushDeliveries)
      .where(lt(pushDeliveries.createdAt, before))
      .returning({ id: pushDeliveries.id })
    return gone.length
  }

  async settings(userId: string) {
    return this.db
      .select({
        type: notificationSettings.type,
        enabled: notificationSettings.enabled,
      })
      .from(notificationSettings)
      .where(eq(notificationSettings.userId, userId))
  }

  async setSetting(userId: string, type: string, enabled: boolean) {
    await this.db
      .insert(notificationSettings)
      .values({ userId, type, enabled })
      .onConflictDoUpdate({
        target: [notificationSettings.userId, notificationSettings.type],
        set: { enabled },
      })
  }
}
