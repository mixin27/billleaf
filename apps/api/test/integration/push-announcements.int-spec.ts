import { getQueueToken } from "@nestjs/bullmq"
import {
  broadcastRecipients,
  user,
  workspaceSubscriptions,
} from "@workspace/db"
import type { Queue } from "bullmq"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import { BroadcastDelivery } from "../../src/admin/broadcasts/broadcast-delivery.js"
import { QUEUES } from "../../src/core/queue/queue.module.js"
import type { PushJob } from "../../src/modules/notifications/notifications.service.js"
import { PushDeliveryService } from "../../src/modules/notifications/push-delivery.service.js"
import { Client, startApp, type TestApp } from "./harness.js"

let t: TestApp
let admin: Client
let queue: Queue
const publish = vi.fn(async () => {})

const env = () => ({
  API_URL: process.env.API_URL!,
  WEB_URL: process.env.WEB_URL!,
  BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET!,
})

beforeAll(async () => {
  t = await startApp()
  queue = t.app.get<Queue>(getQueueToken(QUEUES.push))
  admin = new Client(t)
  await admin.signUp("Announce Admin", "announce.admin@example.test")
  await t.db
    .update(user)
    .set({ twoFactorEnabled: true })
    .where(eq(user.email, "announce.admin@example.test"))
  admin.forgetSessionCache()
})

afterAll(async () => {
  await t?.close()
})

/** The worker's planning step for one broadcast. */
const plan = (broadcastId: string) =>
  new BroadcastDelivery(t.db, env(), async () => {}, {
    queue,
    publish,
  }).plan({ broadcastId, scheduledAt: null })

/** Push jobs queued for one broadcast (and removes them). */
async function takePushes(broadcastId: string) {
  const jobs = (
    await queue.getJobs(["waiting", "delayed", "prioritized"])
  ).filter((j) => (j.data as PushJob).broadcastId === broadcastId)
  for (const j of jobs) await j.remove()
  return jobs.map((j) => j.data as PushJob)
}

async function person(name: string, phone: boolean) {
  const c = new Client(t)
  const { email } = await c.signUp(name)
  const [u] = await t.db.select().from(user).where(eq(user.email, email))
  const token = `ExponentPushToken[ann-${u!.id}]`
  if (phone) await c.post("/v1/me/push-devices", { token, platform: "android" })
  return { c, email, id: u!.id, token }
}

const draft = (body: Record<string, unknown>) =>
  admin.post("/v1/admin/broadcasts", {
    channel: "push",
    kind: "announcement",
    subject: "Maintenance on Sunday",
    bodyMd: "Billleaf is down 02:00–02:30 UTC.",
    pushPath: "/",
    ...body,
  })

describe("push announcements", () => {
  it("reach everyone's inbox and pushes to their phones, with a report", async () => {
    const owner = await person("Ann Owner", true)
    const ws = await owner.c.createWorkspace("Announce Studio")
    await t.db
      .update(workspaceSubscriptions)
      .set({ planKey: "team" })
      .where(eq(workspaceSubscriptions.workspaceId, ws.id))
    const noPhone = await person("Ann NoPhone", false)
    await person("Ann Outsider", true)
    const inv = await owner.c.post("/v1/invitations", {
      email: noPhone.email,
      roleId: (await owner.c.get("/v1/roles")).body.find(
        (r: { slug: string }) => r.slug === "member"
      ).id,
    })
    await noPhone.c.post("/api/auth/organization/accept-invitation", {
      invitationId: inv.body.id,
    })

    const audience = { type: "workspaces", slugs: [ws.slug, "no-such-ws"] }
    const count = await admin.post("/v1/admin/broadcasts/audience", {
      kind: "announcement",
      channel: "push",
      audience,
    })
    expect(count.body).toMatchObject({
      count: 2,
      withPhone: 1,
      unknownWorkspaces: ["no-such-ws"],
    })

    const b = (await draft({ audience })).body
    expect(b).toMatchObject({
      channel: "push",
      pushPath: "/",
      pushReport: null,
    })
    const send = await admin.post(`/v1/admin/broadcasts/${b.id}/send`, {})
    expect(send.body.status).toBe("sending")
    expect(await plan(b.id)).toEqual([])

    // Both have it in the bell, from Billleaf (no workspace).
    for (const p of [owner, noPhone]) {
      const inbox = (await p.c.get("/v1/me/notifications")).body
      expect(inbox.items[0]).toMatchObject({
        type: "platform.announcement",
        title: "Maintenance on Sunday",
        path: "/",
        workspace: null,
      })
      expect(publish).toHaveBeenCalledWith(p.id, {
        type: "notifications",
        unread: inbox.unread,
      })
    }
    const recipients = await t.db
      .select()
      .from(broadcastRecipients)
      .where(eq(broadcastRecipients.broadcastId, b.id))
    expect(
      Object.fromEntries(recipients.map((r) => [r.email, r.status]))
    ).toEqual({ [owner.email]: "sent", [noPhone.email]: "skipped" })

    // One push, to the phone, carrying its inbox row.
    const [job] = await takePushes(b.id)
    const ownerRow = (await owner.c.get("/v1/me/notifications")).body.items[0]
    expect(job).toMatchObject({
      type: "platform.announcement",
      tokens: [owner.token],
      data: { workspace: null, path: "/" },
      source: "announcement",
      notificationIds: { [owner.token]: ownerRow.id },
    })
    // Planning again (a retry) writes nobody twice.
    await plan(b.id)
    expect(await takePushes(b.id)).toEqual([])

    // The worker sends it; the receipt comes back; the owner opens it.
    const push = t.app.get(PushDeliveryService)
    const [ticket] = await push.send(job!)
    await push.checkReceipts([{ id: ticket!.id!, token: owner.token }])
    await owner.c.post(`/v1/me/notifications/${ownerRow.id}/read`)
    const sent = (await admin.get(`/v1/admin/broadcasts/${b.id}`)).body
    expect(sent.status).toBe("sent")
    expect(sent.pushReport).toEqual({
      inbox: 2,
      opened: 1,
      pushes: { sent: 1, delivered: 1, failed: 0 },
    })
  })

  it("sends News from Billleaf only to people who turned it on", async () => {
    const off = await person("News Off", true)
    const on = await person("News On", true)
    const settings = (await on.c.get("/v1/me/notification-settings")).body
    expect(
      settings.items.find((i: { type: string }) => i.type === "platform.news")
    ).toMatchObject({ enabled: false, label: "News from Billleaf" })
    // Service announcements are always on, so they aren't listed.
    expect(
      settings.items.some(
        (i: { type: string }) => i.type === "platform.announcement"
      )
    ).toBe(false)
    expect(
      (
        await on.c.put("/v1/me/notification-settings", {
          type: "platform.announcement",
          enabled: false,
        })
      ).status
    ).toBe(400)

    const audience = { type: "emails", emails: [off.email, on.email] }
    const b = (await draft({ kind: "marketing", audience })).body
    const none = await admin.post(`/v1/admin/broadcasts/${b.id}/send`, {})
    expect(none.status).toBe(422)
    expect(none.body.detail ?? none.body.message).toMatch(/News from Billleaf/)

    await on.c.put("/v1/me/notification-settings", {
      type: "platform.news",
      enabled: true,
    })
    expect(
      (
        await admin.post("/v1/admin/broadcasts/audience", {
          kind: "marketing",
          channel: "push",
          audience,
        })
      ).body
    ).toMatchObject({ count: 1, excludedEmails: [off.email] })
    await admin.post(`/v1/admin/broadcasts/${b.id}/send`, {})
    await plan(b.id)
    const jobs = await takePushes(b.id)
    expect(jobs.map((j) => [j.type, j.tokens])).toEqual([
      ["platform.news", [on.token]],
    ])
    expect((await off.c.get("/v1/me/notifications")).body.items).toEqual([])
  })

  it("keeps pushes short, and tests on the admin's own phones", async () => {
    const long = await draft({
      subject: "x".repeat(51),
      audience: { type: "all" },
    })
    expect(long.status).toBe(422)

    const b = (await draft({ audience: { type: "all" } })).body
    const noPhone = await admin.post(`/v1/admin/broadcasts/${b.id}/test`)
    expect(noPhone.status).toBe(422)
    const token = "ExponentPushToken[announce-admin]"
    await admin.post("/v1/me/push-devices", { token, platform: "ios" })
    expect((await admin.post(`/v1/admin/broadcasts/${b.id}/test`)).status).toBe(
      204
    )
    const [test] = await takePushes(b.id)
    expect(test).toMatchObject({
      title: "[Test] Maintenance on Sunday",
      tokens: [token],
      source: "test",
    })
    // A test reaches nobody's inbox.
    expect((await admin.get("/v1/me/notifications")).body.items).toEqual([])
    await admin.del(`/v1/admin/broadcasts/${b.id}`)
  })

  it("can send a maintenance notice as a push to everyone", async () => {
    const res = await admin.post("/v1/admin/notices", {
      kind: "maintenance",
      title: "Database upgrade tonight",
      alsoPush: true,
    })
    expect(res.status).toBe(201)
    const list = (await admin.get("/v1/admin/broadcasts")).body.items
    const pushed = list.find(
      (b: { subject: string }) => b.subject === "Database upgrade tonight"
    )
    expect(pushed).toMatchObject({
      channel: "push",
      kind: "announcement",
      bodyMd: "Open Billleaf for the details.",
      audience: { type: "all" },
      status: "sending",
    })
    // Don't leave it for a worker to send to every test user.
    await admin.post(`/v1/admin/broadcasts/${pushed.id}/cancel`)
    await admin.post(`/v1/admin/notices/${res.body.id}/end`)
  })
})
