import { getQueueToken } from "@nestjs/bullmq"
import { notifications, user, workspaceSubscriptions } from "@workspace/db"
import type { Queue } from "bullmq"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import { QUEUES } from "../../src/core/queue/queue.module.js"
import type { PushJob } from "../../src/modules/notifications/notifications.service.js"
import { PushDeliveryService } from "../../src/modules/notifications/push-delivery.service.js"
import { RealtimeService } from "../../src/modules/realtime/realtime.service.js"
import { Client, startApp, type TestApp } from "./harness.js"

let t: TestApp

beforeAll(async () => {
  t = await startApp()
})

afterAll(async () => {
  await t?.close()
})

describe("notification inbox", () => {
  it("reaches members with and without a phone, and keeps read state", async () => {
    const owner = new Client(t)
    await owner.signUp("Inbox Owner")
    const ws = await owner.createWorkspace("Inbox Studio")
    await t.db
      .update(workspaceSubscriptions)
      .set({ planKey: "team" })
      .where(eq(workspaceSubscriptions.workspaceId, ws.id))
    const accountant = (await owner.get("/v1/roles")).body.find(
      (r: { slug: string }) => r.slug === "accountant"
    )
    const mate = new Client(t)
    const { email } = await mate.signUp("Inbox Mate")
    const [mateUser] = await t.db
      .select()
      .from(user)
      .where(eq(user.email, email))
    const inv = await owner.post("/v1/invitations", {
      email,
      roleId: accountant.id,
    })
    await mate.post("/api/auth/organization/accept-invitation", {
      invitationId: inv.body.id,
    })

    const queue = t.app.get<Queue>(getQueueToken(QUEUES.push))
    const pushes = async () =>
      (await queue.getJobs(["waiting", "delayed", "prioritized"]))
        .map((j) => j.data as PushJob)
        .filter((d) => d.data?.workspace?.id === ws.id)
    const publish = vi.spyOn(t.app.get(RealtimeService), "publish")

    const client = (await owner.post("/v1/clients", { name: "Contoso" })).body
    const accept = async () => {
      const q = (
        await owner.post("/v1/quotes", {
          clientId: client.id,
          title: "Retainer",
          lines: [{ description: "Work", quantity: 1, unitPrice: 10_000 }],
        })
      ).body
      await owner.post(`/v1/quotes/${q.id}/send`)
      await owner.post(`/v1/quotes/${q.id}/accept`)
      return q
    }

    // No phone yet: the inbox gets it, no push is queued.
    const q1 = await accept()
    expect(await pushes()).toHaveLength(0)
    expect(publish).toHaveBeenCalledWith(mateUser!.id, {
      type: "notifications",
      unread: 1,
    })
    const first = await mate.get("/v1/me/notifications")
    expect(first.status).toBe(200)
    expect(first.body).toMatchObject({ unread: 1, nextCursor: null })
    expect(first.body.items).toEqual([
      expect.objectContaining({
        type: "quote.answered",
        title: "Contoso accepted QUO-0001",
        path: `/quote/${q1.id}`,
        workspace: { id: ws.id, slug: ws.slug, name: "Inbox Studio" },
        readAt: null,
      }),
    ])
    // The one who did it isn't told.
    expect((await owner.get("/v1/me/notifications")).body).toMatchObject({
      items: [],
      unread: 0,
    })

    // With a phone: the push carries its inbox row, to be read on tap.
    const token = `ExponentPushToken[inbox-${ws.id}]`
    await mate.post("/v1/me/push-devices", { token, platform: "android" })
    await accept()
    const sent = await pushes()
    expect(sent).toHaveLength(1)
    const latest = (await mate.get("/v1/me/notifications?limit=1")).body
    expect(latest.unread).toBe(2)
    expect(sent[0]!.notificationIds).toEqual({ [token]: latest.items[0].id })

    // Paging, newest first.
    expect(latest.items[0].title).toBe("Contoso accepted QUO-0002")
    const next = await mate.get(
      `/v1/me/notifications?limit=1&cursor=${encodeURIComponent(latest.nextCursor)}`
    )
    expect(next.body.items.map((i: { title: string }) => i.title)).toEqual([
      "Contoso accepted QUO-0001",
    ])
    expect(next.body.nextCursor).toBeNull()
    expect(
      (await mate.get("/v1/me/notifications?cursor=nonsense")).status
    ).toBe(400)

    // Someone else's notification can't be touched.
    expect(
      (await owner.post(`/v1/me/notifications/${latest.items[0].id}/read`))
        .status
    ).toBe(404)
    const read = await mate.post(
      `/v1/me/notifications/${latest.items[0].id}/read`
    )
    expect(read.body).toEqual({ unread: 1 })
    expect(publish).toHaveBeenLastCalledWith(mateUser!.id, {
      type: "notifications",
      unread: 1,
    })
    expect(
      (await mate.get("/v1/me/notifications?unread=true")).body.items
    ).toHaveLength(1)
    expect((await mate.post("/v1/me/notifications/read-all")).body).toEqual({
      unread: 0,
    })
    expect((await mate.get("/v1/me/notifications/unread-count")).body).toEqual({
      unread: 0,
    })

    // Turned off: neither the inbox nor the phone hears about it.
    await mate.put("/v1/me/notification-settings", {
      type: "quote.answered",
      enabled: false,
    })
    await accept()
    expect((await mate.get("/v1/me/notifications")).body.items).toHaveLength(2)

    // The daily clean-up drops notifications older than 90 days.
    await t.db
      .update(notifications)
      .set({ createdAt: new Date(Date.now() - 91 * 86_400_000) })
      .where(eq(notifications.id, latest.items[0].id))
    await t.app.get(PushDeliveryService).prune()
    expect((await mate.get("/v1/me/notifications")).body.items).toHaveLength(1)

    publish.mockRestore()
    for (const j of await queue.getJobs(["waiting", "delayed"]))
      if ((j.data as PushJob).data?.workspace?.id === ws.id) await j.remove()
  })

  it("needs a signed-in user", async () => {
    const anon = new Client(t)
    expect((await anon.get("/v1/me/notifications")).status).toBe(401)
  })
})
