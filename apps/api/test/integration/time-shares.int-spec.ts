import { portalTokens } from "@workspace/db"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { newPortalToken } from "../../src/modules/portal/portal-tokens.js"
import { Client, startApp, type TestApp } from "./harness.js"

let t: TestApp

beforeAll(async () => {
  t = await startApp()
})

afterAll(async () => {
  await t?.close()
})

const today = () => new Date().toISOString().slice(0, 10)

/** A workspace with a client, an hourly project at 100.00/h and 2.5 h of time. */
async function studio(name: string) {
  const owner = new Client(t)
  await owner.signUp(`${name} Owner`)
  const ws = await owner.createWorkspace(name)
  const client = (
    await owner.post("/v1/clients", {
      name: `${name} Client`,
      email: `${name.toLowerCase()}@client.test`,
    })
  ).body
  const project = (
    await owner.post("/v1/projects", {
      name: `${name} Site`,
      clientId: client.id,
      billing: "hourly",
      currency: "USD",
      hourlyRate: 10_000,
    })
  ).body
  for (const [minutes, description] of [
    [90, "Wireframes"],
    [60, "Client call"],
  ] as const)
    await owner.post("/v1/time-entries", {
      projectId: project.id,
      entryDate: today(),
      durationMinutes: minutes,
      description,
      billable: true,
    })
  return { owner, ws, client, project }
}

/** GET without any session, like a client opening the link. */
const anon = (url: string) =>
  t.app.inject({ method: "GET", url, headers: { origin: "https://x.test" } })

describe("shared time reports (ADR-0026)", () => {
  it("shares a client's time by link, hiding amounts and names until asked", async () => {
    const a = await studio("Alpha")
    const b = await studio("Beta")

    const created = await a.owner.post("/v1/time-shares", {
      name: "December for Alpha Client",
      clientId: a.client.id,
      period: "this_month",
    })
    expect(created.status).toBe(201)
    expect(created.body).toMatchObject({
      status: "active",
      showAmounts: false,
      clientName: "Alpha Client",
    })
    const token = created.body.url.split("/share/time/")[1]
    expect(token).toMatch(/^[\w-]{40,}$/)

    // Opened by anyone with the link: this workspace's time only.
    const page = await anon(`/v1/public/time-shares/${token}`)
    expect(page.statusCode).toBe(200)
    const report = page.json()
    expect(report).toMatchObject({
      title: "December for Alpha Client",
      clientName: "Alpha Client",
      workspace: { name: "Alpha" },
      totalSeconds: 9000,
      amounts: [],
    })
    expect(report.entries.items).toHaveLength(2)
    expect(report.entries.items[0].member).toBeNull()
    expect(report.byProject).toEqual([
      expect.objectContaining({
        label: "Alpha Site",
        seconds: 9000,
        amounts: [],
      }),
    ])

    // Amounts and names once turned on; never costs or invoices.
    await a.owner.patch(`/v1/time-shares/${created.body.id}`, {
      showAmounts: true,
      showMembers: true,
    })
    const priced = (await anon(`/v1/public/time-shares/${token}`)).json()
    expect(priced.amounts).toEqual([{ currency: "USD", amount: 25_000 }])
    expect(priced.entries.items[0].member).toBe("Alpha Owner")
    const csv = await anon(`/v1/public/time-shares/${token}/csv`)
    expect(csv.statusCode).toBe(200)
    expect(csv.headers["content-type"]).toContain("text/csv")
    const header = csv.body.replace(/^﻿/, "").split("\r\n")[0]!
    expect(header).toContain("Member")
    expect(header).toContain("Amount")
    expect(header).not.toContain("Cost")
    expect(header).not.toContain("Invoice")

    // Another workspace can't reach it, or point it at its own client.
    expect(
      (await b.owner.get(`/v1/time-shares`)).body.items.map(
        (s: { id: string }) => s.id
      )
    ).not.toContain(created.body.id)
    expect(
      (
        await b.owner.post("/v1/time-shares", {
          name: "Sneaky",
          clientId: a.client.id,
          period: "this_month",
        })
      ).status
    ).toBe(400)
    expect(
      (
        await a.owner.post("/v1/time-shares", {
          name: "Mismatch",
          clientId: a.client.id,
          projectIds: [b.project.id],
          period: "this_month",
        })
      ).status
    ).toBe(400)

    // Revoked: gone at once. Unknown tokens look the same.
    const revoked = await a.owner.post(
      `/v1/time-shares/${created.body.id}/revoke`
    )
    expect(revoked.body.status).toBe("revoked")
    const after = await anon(`/v1/public/time-shares/${token}`)
    expect(after.statusCode).toBe(404)
    expect(after.json().code).toBe("share_unavailable")
    expect(
      (await anon(`/v1/public/time-shares/not-a-real-token`)).statusCode
    ).toBe(404)
  })

  it("shows a client their time in the portal only when the workspace turns it on", async () => {
    const a = await studio("Gamma")
    const { token, hash } = newPortalToken()
    await t.db.insert(portalTokens).values({
      workspaceId: a.ws.id,
      clientId: a.client.id,
      email: "gamma@client.test",
      kind: "link",
      tokenHash: hash,
      expiresAt: new Date(Date.now() + 3600_000),
    })
    const session = await t.app.inject({
      method: "POST",
      url: "/v1/portal/session",
      headers: {
        origin: "http://localhost:3000",
        "content-type": "application/json",
      },
      payload: JSON.stringify({ token }),
    })
    expect(session.statusCode).toBe(200)
    const cookie = String(session.headers["set-cookie"]).split(";")[0]!
    const portal = (url: string) =>
      t.app.inject({
        method: "GET",
        url: `/v1/portal/${encodeURIComponent(a.ws.slug)}${url}`,
        headers: { origin: "http://localhost:3000", cookie },
      })

    expect((await portal("/time")).statusCode).toBe(404)

    await a.owner.patch("/v1/workspace", { portalTime: "hours" })
    const hours = await portal("/time")
    expect(hours.statusCode).toBe(200)
    expect(hours.json()).toMatchObject({
      totalSeconds: 9000,
      amounts: [],
      showMembers: false,
    })

    await a.owner.patch("/v1/workspace", { portalTime: "amounts" })
    expect((await portal("/time")).json().amounts).toEqual([
      { currency: "USD", amount: 25_000 },
    ])
    // Another month is empty.
    expect((await portal("/time?month=2001-01")).json().totalSeconds).toBe(0)
  })
})
