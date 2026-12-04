import { user } from "@workspace/db"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { Client, startApp, type TestApp } from "./harness.js"

let t: TestApp
let admin: Client

beforeAll(async () => {
  t = await startApp()
  admin = new Client(t)
  await admin.signUp("Notices Admin", "notices.admin@example.test")
  await t.db
    .update(user)
    .set({ twoFactorEnabled: true })
    .where(eq(user.email, "notices.admin@example.test"))
  admin.forgetSessionCache()
})

afterAll(async () => {
  // Never leave the shared Valkey switched on.
  await admin?.put("/v1/admin/maintenance", { on: false })
  await t?.close()
})

const inMinutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString()

describe("site notices", () => {
  it("shows notices only inside their window, and lets admins end them", async () => {
    const anon = new Client(t)
    const showing = await admin.post("/v1/admin/notices", {
      kind: "maintenance",
      title: "Planned maintenance on Sunday",
      body: "Billleaf will be down for about 30 minutes.",
      startsAt: inMinutes(60),
      endsAt: inMinutes(90),
    })
    expect(showing.status).toBe(201)
    expect(showing.body).toMatchObject({
      state: "showing",
      dismissible: true,
    })

    const upcoming = await admin.post("/v1/admin/notices", {
      kind: "info",
      title: "Not yet",
      showFrom: inMinutes(30),
    })
    expect(upcoming.body).toMatchObject({ state: "upcoming" })

    const incident = await admin.post("/v1/admin/notices", {
      kind: "incident",
      title: "Emails are delayed",
      dismissible: true,
    })

    const ended = await admin.post("/v1/admin/notices", {
      kind: "info",
      title: "Already over",
      showFrom: inMinutes(-60),
      endsAt: inMinutes(-1),
    })
    expect(ended.body).toMatchObject({ state: "ended" })

    const bad = await admin.post("/v1/admin/notices", {
      kind: "info",
      title: "Backwards",
      showFrom: inMinutes(10),
      endsAt: inMinutes(5),
    })
    expect(bad.status).toBe(422)

    const status = await anon.get("/v1/public/status")
    expect(status.status).toBe(200)
    const titles = status.body.notices.map((n: { title: string }) => n.title)
    expect(titles).toContain("Planned maintenance on Sunday")
    expect(titles).toContain("Emails are delayed")
    expect(titles).not.toContain("Not yet")
    expect(titles).not.toContain("Already over")
    // Incidents come first and can't be dismissed.
    expect(status.body.notices[0]).toMatchObject({
      title: "Emails are delayed",
      dismissible: false,
    })
    expect(status.body.maintenance).toMatchObject({ on: false })

    const end = await admin.post(`/v1/admin/notices/${incident.body.id}/end`)
    expect(end.body).toMatchObject({ state: "ended" })
    const after = await anon.get("/v1/public/status")
    expect(
      after.body.notices.map((n: { title: string }) => n.title)
    ).not.toContain("Emails are delayed")

    // Only platform admins manage notices.
    const someone = new Client(t)
    await someone.signUp()
    expect((await someone.get("/v1/admin/notices")).status).toBe(404)

    expect(
      (await admin.del(`/v1/admin/notices/${upcoming.body.id}`)).status
    ).toBe(204)
  })
})

describe("maintenance mode", () => {
  it("answers 503 to users while on, but not to health, status, sign-in or platform admins", async () => {
    const owner = new Client(t)
    await owner.signUp()
    await owner.createWorkspace()
    expect((await owner.get("/v1/me")).status).toBe(200)

    const on = await admin.put("/v1/admin/maintenance", {
      on: true,
      message: "Upgrading the database.",
      until: inMinutes(30),
    })
    expect(on.status).toBe(200)
    expect(on.body).toMatchObject({ on: true })

    const blocked = await owner.get("/v1/me")
    expect(blocked.status).toBe(503)
    expect(blocked.body).toMatchObject({
      code: "maintenance",
      detail: "Upgrading the database.",
    })
    expect(blocked.body.until).toBeTruthy()
    // Browsers can read it (CORS headers are set before the gate answers).
    const raw = await t.app.inject({
      method: "GET",
      url: "/v1/me",
      headers: owner.headers(),
    })
    expect(raw.statusCode).toBe(503)
    expect(raw.headers["access-control-allow-origin"]).toBe(
      "http://localhost:3000"
    )
    expect(raw.headers["retry-after"]).toBe("60")
    // Anonymous public routes too.
    const anon = new Client(t)
    expect(
      (await anon.get("/v1/public/email/unsubscribe?token=x.yyyyyyyyyy")).status
    ).toBe(503)

    // Still answering:
    expect((await anon.get("/health/live")).status).toBe(200)
    const status = await anon.get("/v1/public/status")
    expect(status.status).toBe(200)
    expect(status.body.maintenance).toMatchObject({
      on: true,
      message: "Upgrading the database.",
    })
    expect((await anon.get("/api/auth/get-session")).status).toBe(200)
    // Platform admins work normally.
    expect((await admin.get("/v1/me")).status).not.toBe(503)
    expect((await admin.get("/v1/admin/maintenance")).body).toMatchObject({
      on: true,
    })
    // Non-admins can't switch it off.
    expect(
      (await owner.put("/v1/admin/maintenance", { on: false })).status
    ).toBe(404)

    await admin.put("/v1/admin/maintenance", { on: false })
    expect((await owner.get("/v1/me")).status).toBe(200)
  })
})
