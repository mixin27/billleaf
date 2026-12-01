import { workspaceSubscriptions } from "@workspace/db"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { Client, startApp, type TestApp } from "./harness.js"

let t: TestApp

beforeAll(async () => {
  t = await startApp()
})

afterAll(async () => {
  await t?.close()
})

/** A request without any session (a visitor). */
const visit = (url: string) => t.app.inject({ method: "GET", url })

describe("portfolio", () => {
  it("publishes only what's allowed, from the snapshot, with no money", async () => {
    const owner = new Client(t)
    await owner.signUp("Portfolio Owner")
    const ws = await owner.createWorkspace("Folio")

    // Created on first use, addressed by the workspace slug; unpublished.
    const first = await owner.get("/v1/portfolio")
    expect(first.status).toBe(200)
    expect(first.body.settings).toMatchObject({
      handle: ws.slug,
      published: false,
    })
    expect(first.body.showcase).toBe(false)
    expect((await visit(`/v1/public/portfolio/${ws.slug}`)).statusCode).toBe(
      404
    )

    // Handle rules: format, reserved words, taken elsewhere.
    expect(
      (await owner.get("/v1/portfolio/handle-check?handle=admin")).body
    ).toMatchObject({ available: false })
    expect((await owner.put("/v1/portfolio", { handle: "a_b" })).status).toBe(
      422
    )
    const other = new Client(t)
    await other.signUp("Other Owner")
    await other.createWorkspace("Other Studio")
    await other.get("/v1/portfolio")
    const handle = `folio-${Date.now().toString(36)}`
    expect((await other.put("/v1/portfolio", { handle })).status).toBe(200)
    const taken = await owner.put("/v1/portfolio", { handle })
    expect(taken.status).toBe(409)
    expect(taken.body.code).toBe("portfolio_handle_taken")
    expect(
      (await owner.get(`/v1/portfolio/handle-check?handle=${handle}`)).body
        .available
    ).toBe(false)

    // Profile, a service with a price, work naming a client.
    const mine = `mine-${Date.now().toString(36)}`
    await owner.put("/v1/portfolio", {
      handle: mine,
      tagline: "Brand and web design",
      languages: ["English", "Burmese"],
    })
    expect(
      (
        await owner.post("/v1/portfolio/services", {
          title: "Website",
          fromAmount: 30_000,
          currency: "USD",
        })
      ).status
    ).toBe(201)
    expect(
      (
        await owner.post("/v1/portfolio/work", {
          title: "Shop redesign",
          year: 2026,
          clientName: "Corner Shop",
        })
      ).status
    ).toBe(201)

    // A paid invoice: the first badges and points.
    const client = (await owner.post("/v1/clients", { name: "Corner Shop" }))
      .body
    const invoice = (
      await owner.post("/v1/invoices", {
        clientId: client.id,
        lines: [{ description: "Design", quantity: 1, unitPrice: 50_000 }],
      })
    ).body
    await owner.post(`/v1/invoices/${invoice.id}/issue`)
    expect(
      (
        await owner.post(`/v1/invoices/${invoice.id}/payments`, {
          amount: 50_000,
        })
      ).status
    ).toBe(201)

    const published = await owner.post("/v1/portfolio/publish", {
      published: true,
    })
    expect(published.status).toBe(200)
    // 1 client (20) + 1 paid invoice (5) + 1 month (10) = 35: still a
    // seed, at its third level.
    expect(published.body.snapshot).toMatchObject({
      points: 35,
      stage: 1,
      stageName: "seed",
      level: 3,
      levelName: "Seed III",
    })
    expect(
      published.body.snapshot.badges.map(
        (b: { key: string; tierName: string }) => [b.key, b.tierName]
      )
    ).toEqual([
      ["clients", "Bronze"],
      ["invoices", "Bronze"],
    ])
    expect(published.body.snapshot.badges[0].next.label).toBe(
      "Silver at 5 clients"
    )
    // 1 of 3 months is closer than 1 of 5 clients.
    expect(published.body.snapshot.nextGoal).toBe(
      "Monthly streak: Bronze at 3 months in a row"
    )

    // Free: profile, services and the leaf; no work or stats.
    const page = await visit(`/v1/public/portfolio/${mine}`)
    expect(page.statusCode).toBe(200)
    expect(page.headers["cache-control"]).toBe("public, max-age=300")
    const free = page.json()
    expect(free.blocks).toEqual(["profile", "services", "leaf"])
    expect(free.name).toBe("Folio")
    expect(free.services[0]).toMatchObject({ title: "Website" })
    expect(free.work).toEqual([])
    expect(free.stats).toBeNull()
    expect(free.leaf).toMatchObject({ stage: 1, levelName: "Seed III" })
    expect(free.leaf.badges).toHaveLength(2)
    // Never business data: no points, invoice ids or totals.
    const text = page.body
    expect(text).not.toContain(invoice.id)
    expect(text).not.toContain("50000")
    expect(text).not.toContain('"points"')

    // Pro: work and stats appear, in the owner's order.
    await t.db
      .update(workspaceSubscriptions)
      .set({ planKey: "pro" })
      .where(eq(workspaceSubscriptions.workspaceId, ws.id))
    await owner.put("/v1/portfolio", {
      blocks: [
        { key: "leaf", enabled: true },
        { key: "profile", enabled: true },
        { key: "work", enabled: true },
        { key: "stats", enabled: true },
        { key: "services", enabled: false },
      ],
    })
    const pro = (await visit(`/v1/public/portfolio/${mine}`)).json()
    expect(pro.blocks).toEqual(["leaf", "profile", "work", "stats"])
    expect(pro.work[0]).toMatchObject({
      title: "Shop redesign",
      clientName: "Corner Shop",
    })
    expect(pro.services).toEqual([])
    expect(pro.stats).toMatchObject({ clients: "1+", onTimeRate: null })
    // Saving only the layout (or only an order) keeps everything else.
    expect(pro.tagline).toBe("Brand and web design")
    expect(pro.languages).toEqual(["English", "Burmese"])
    const work = (await owner.get("/v1/portfolio")).body.work[0]
    await owner.patch(`/v1/portfolio/work/${work.id}`, { position: 3 })
    expect((await owner.get("/v1/portfolio")).body.work[0]).toMatchObject({
      position: 3,
      clientName: "Corner Shop",
      year: 2026,
    })

    // Members can read, not change.
    const outsider = new Client(t)
    await outsider.signUp("Not a member")
    outsider.workspaceId = ws.id
    expect((await outsider.get("/v1/portfolio")).status).toBe(403)

    // Unpublish: gone at once; the address stays this workspace's.
    await owner.post("/v1/portfolio/publish", { published: false })
    expect((await visit(`/v1/public/portfolio/${mine}`)).statusCode).toBe(404)
    expect(
      (await other.get(`/v1/portfolio/handle-check?handle=${mine}`)).body
        .available
    ).toBe(false)
  })
})
