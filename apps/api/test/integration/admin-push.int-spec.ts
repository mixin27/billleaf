import { auditLogs, pushDeliveries, pushDevices, user } from "@workspace/db"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { PushDeliveryService } from "../../src/modules/notifications/push-delivery.service.js"
import {
  LogPushProvider,
  PUSH_PROVIDER,
} from "../../src/modules/notifications/push.provider.js"
import { Client, startApp, type TestApp } from "./harness.js"

let t: TestApp
let admin: Client
let member: Client
let memberId: string

beforeAll(async () => {
  t = await startApp()
  admin = new Client(t)
  await admin.signUp("Push Admin", "push.admin@example.test")
  await t.db
    .update(user)
    .set({ twoFactorEnabled: true })
    .where(eq(user.email, "push.admin@example.test"))
  admin.forgetSessionCache()

  member = new Client(t)
  const { email } = await member.signUp("Phone Owner")
  const [u] = await t.db.select().from(user).where(eq(user.email, email))
  memberId = u!.id
})

afterAll(async () => {
  await t?.close()
})

const token = `ExponentPushToken[admin-push-${Math.random().toString(36).slice(2)}]`

describe("admin push notifications", () => {
  it("lists a user's devices, sends a test push and records its receipt", async () => {
    const reg = await member.post("/v1/me/push-devices", {
      token,
      platform: "android",
      deviceName: "Galaxy",
      appVersion: "1.0.1",
    })
    expect(reg.status).toBe(204)

    const list = await admin.get(`/v1/admin/users/${memberId}/devices`)
    expect(list.status).toBe(200)
    expect(list.body.items).toEqual([
      expect.objectContaining({
        platform: "android",
        deviceName: "Galaxy",
        appVersion: "1.0.1",
        lastDelivery: null,
      }),
    ])
    const deviceId = list.body.items[0].id as string

    const provider = t.app.get<LogPushProvider>(PUSH_PROVIDER)
    const test = await admin.post(`/v1/admin/push/devices/${deviceId}/test`)
    expect(test.status).toBe(200)
    expect(test.body).toMatchObject({ status: "accepted", error: null })
    expect(provider.sent.at(-1)).toMatchObject({
      to: token,
      title: "Test from Billleaf",
      data: { type: "test" },
    })

    const [row] = await t.db
      .select()
      .from(pushDeliveries)
      .where(eq(pushDeliveries.ticketId, test.body.ticketId))
    expect(row).toMatchObject({
      userId: memberId,
      deviceId,
      platform: "android",
      source: "test",
      status: "accepted",
    })

    // The receipt check, as the push worker runs it later.
    await t.app
      .get(PushDeliveryService)
      .checkReceipts([{ id: test.body.ticketId, token }])

    const after = await admin.get(`/v1/admin/users/${memberId}/devices`)
    expect(after.body.items[0].lastDelivery).toMatchObject({
      status: "delivered",
    })

    const log = await admin.get(
      `/v1/admin/push/deliveries?source=test&user=${encodeURIComponent("phone.owner")}`
    )
    expect(log.status).toBe(200)
    expect(log.body.items[0]).toMatchObject({
      source: "test",
      status: "delivered",
      user: { id: memberId },
    })

    const health = await admin.get("/v1/admin/push/health?days=7")
    expect(health.status).toBe(200)
    expect(health.body.byDay).toHaveLength(7)
    expect(health.body.totals.delivered).toBeGreaterThanOrEqual(1)
    expect(health.body.byDay.at(-1).delivered).toBeGreaterThanOrEqual(1)
    expect(health.body.devices).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ platform: "android", appVersion: "1.0.1" }),
      ])
    )

    const [audit] = await t.db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.action, "admin.push_test"),
          eq(auditLogs.resourceId, deviceId)
        )
      )
    expect(audit).toBeTruthy()
  })

  it("removes a device with a reason, audited", async () => {
    const [device] = await t.db
      .select()
      .from(pushDevices)
      .where(eq(pushDevices.token, token))
    const noReason = await admin.request(
      "DELETE",
      `/v1/admin/push/devices/${device!.id}`,
      { reason: "" }
    )
    expect(noReason.status).toBe(422)

    const res = await admin.request(
      "DELETE",
      `/v1/admin/push/devices/${device!.id}`,
      { reason: "Stale phone" }
    )
    expect(res.status).toBe(204)
    const list = await admin.get(`/v1/admin/users/${memberId}/devices`)
    expect(list.body.items).toEqual([])

    // The log keeps the push, without the device.
    const [kept] = await t.db
      .select()
      .from(pushDeliveries)
      .where(eq(pushDeliveries.userId, memberId))
    expect(kept).toMatchObject({ deviceId: null, status: "delivered" })

    const [audit] = await t.db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.action, "admin.push_device_removed"),
          eq(auditLogs.resourceId, device!.id)
        )
      )
    expect(audit?.metadata).toMatchObject({ reason: "Stale phone" })
  })

  it("is hidden from everyone else", async () => {
    for (const url of [
      "/v1/admin/push/health",
      "/v1/admin/push/deliveries",
      `/v1/admin/users/${memberId}/devices`,
    ])
      expect((await member.get(url)).status).toBe(404)
  })
})
