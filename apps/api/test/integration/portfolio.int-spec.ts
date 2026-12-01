import {
  organization,
  portfolioInquiries,
  portfolioPages,
  portfolioSnapshots,
  workspaceSubscriptions,
} from "@workspace/db"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import zlib from "node:zlib"

import { ClsService } from "nestjs-cls"

import { ENV, type Env } from "../../src/core/config/env.js"
import { PortfolioService } from "../../src/modules/portfolio/portfolio.service.js"
import { MailService } from "../../src/mail/mail.service.js"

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
    // Testimonials came later: appended, on.
    expect(pro.blocks).toEqual([
      "leaf",
      "profile",
      "work",
      "stats",
      "testimonials",
    ])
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

describe("portfolio testimonials and hire me", () => {
  /** A browser-like visitor (only the portal cookie), from its own IP. */
  class Visitor {
    cookie: string | null = null
    constructor(
      private readonly ip = `10.200.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`
    ) {}
    async request(method: string, url: string, body?: unknown) {
      const res = await t.app.inject({
        method: method as "GET",
        url,
        remoteAddress: this.ip,
        headers: {
          origin: "http://localhost:3000",
          ...(body !== undefined ? { "content-type": "application/json" } : {}),
          ...(this.cookie ? { cookie: this.cookie } : {}),
        },
        payload: body === undefined ? undefined : JSON.stringify(body),
      })
      const set = res.headers["set-cookie"]
      const c = (Array.isArray(set) ? set[0] : set) as string | undefined
      if (c) this.cookie = c.split(";")[0]!
      let json: any
      try {
        json = res.body ? JSON.parse(res.body) : undefined
      } catch {
        json = res.body
      }
      return { status: res.statusCode, body: json }
    }
    get = (url: string) => this.request("GET", url)
    post = (url: string, body: unknown = {}) => this.request("POST", url, body)
    put = (url: string, body: unknown = {}) => this.request("PUT", url, body)
  }

  it("collects testimonials in the portal, shown once approved", async () => {
    const mail = t.app.get(MailService)
    const sent: any[] = []
    const spy = vi
      .spyOn(mail, "send")
      .mockImplementation(async (m) => void sent.push(m))
    try {
      const owner = new Client(t)
      await owner.signUp("Kind Owner")
      const ws = await owner.createWorkspace("Kind Studio")
      await t.db
        .update(workspaceSubscriptions)
        .set({ planKey: "pro" })
        .where(eq(workspaceSubscriptions.workspaceId, ws.id))
      const handle = `kind-${Date.now().toString(36)}`
      await owner.put("/v1/portfolio", { handle })
      await owner.post("/v1/portfolio/publish", { published: true })
      const client = (
        await owner.post("/v1/clients", {
          name: "Corner Cafe",
          email: "owner@cafe.test",
        })
      ).body
      const invoice = (
        await owner.post("/v1/invoices", {
          clientId: client.id,
          lines: [{ description: "Menu", quantity: 1, unitPrice: 20_000 }],
        })
      ).body
      await owner.post(`/v1/invoices/${invoice.id}/issue`)

      // The client signs in to the portal.
      const base = `/v1/portal/${encodeURIComponent(ws.slug)}`
      const visitor = new Visitor()
      sent.length = 0
      await visitor.post(`${base}/sign-in`, { email: "owner@cafe.test" })
      const link = /https?:\/\/\S+?token=[\w-]+/.exec(sent[0].text)![0]
      await visitor.post("/v1/portal/session", {
        token: new URL(link).searchParams.get("token"),
      })

      // Not before an invoice is paid.
      expect((await visitor.get(`${base}/testimonial`)).body).toMatchObject({
        canWrite: false,
        testimonial: null,
        businessName: "Kind Studio",
      })
      const words = {
        body: "They redid our whole menu in a week. Lovely to work with.",
        authorName: "Mya",
        authorRole: "Owner, Corner Cafe",
        consent: true,
      }
      expect((await visitor.put(`${base}/testimonial`, words)).status).toBe(403)

      await owner.post(`/v1/invoices/${invoice.id}/payments`, {
        amount: 20_000,
      })
      // Consent is required.
      expect(
        (await visitor.put(`${base}/testimonial`, { ...words, consent: false }))
          .status
      ).toBe(422)
      sent.length = 0
      const saved = await visitor.put(`${base}/testimonial`, words)
      expect(saved.status).toBe(200)
      expect(saved.body.testimonial).toMatchObject({
        status: "pending",
        authorName: "Mya",
      })
      expect(sent.map((m) => m.subject)).toContain(
        "Corner Cafe left a testimonial"
      )

      // Not public until approved.
      const visit = () =>
        new Visitor("198.51.100.1").get(`/v1/public/portfolio/${handle}`)
      expect((await visit()).body.testimonials).toEqual([])
      const mine = (await owner.get("/v1/portfolio")).body
      expect(mine.pending).toEqual({ testimonials: 1, inquiries: 0 })
      const list = (await owner.get("/v1/portfolio/testimonials")).body.items
      expect(list[0]).toMatchObject({
        clientName: "Corner Cafe",
        status: "pending",
      })
      await owner.post(`/v1/portfolio/testimonials/${list[0].id}/approve`)
      const page = await visit()
      expect(page.body.testimonials).toEqual([
        {
          id: list[0].id,
          body: words.body,
          authorName: "Mya",
          authorRole: "Owner, Corner Cafe",
        },
      ])
      // Nothing about who agreed or from where.
      const text = JSON.stringify(page.body)
      expect(text).not.toContain("owner@cafe.test")
      expect(text).not.toContain("ipAddress")

      // Approved: locked for the client; it counts towards the leaf.
      expect((await visitor.put(`${base}/testimonial`, words)).status).toBe(403)
      const snap = (await owner.post("/v1/portfolio/refresh")).body.snapshot
      expect(
        snap.badges.find((b: { key: string }) => b.key === "kindWords")
      ).toMatchObject({ tierName: "Bronze" })

      // The client can ask for it to come down; the owner sees that.
      expect(
        (await visitor.post(`${base}/testimonial/remove`)).body.testimonial
          .status
      ).toBe("removal_requested")
      expect((await visit()).body.testimonials).toEqual([])

      // Free plans keep testimonials but don't show the block.
      await owner.post(`/v1/portfolio/testimonials/${list[0].id}/approve`)
      await t.db
        .update(workspaceSubscriptions)
        .set({ planKey: "free" })
        .where(eq(workspaceSubscriptions.workspaceId, ws.id))
      const free = (await visit()).body
      expect(free.blocks).not.toContain("testimonials")
      expect(free.testimonials).toEqual([])
    } finally {
      spy.mockRestore()
    }
  })

  it("takes Hire me requests into an inbox, dropping spam quietly", async () => {
    const mail = t.app.get(MailService)
    const sent: any[] = []
    const spy = vi
      .spyOn(mail, "send")
      .mockImplementation(async (m) => void sent.push(m))
    try {
      const owner = new Client(t)
      await owner.signUp("Hire Owner")
      const ws = await owner.createWorkspace("Hire Studio")
      const handle = `hire-${Date.now().toString(36)}`
      await owner.put("/v1/portfolio", { handle, hireIntro: "Booking March" })
      const url = `/v1/public/portfolio/${handle}`

      // Unpublished: no form.
      expect((await new Visitor().get(`${url}/hire-token`)).status).toBe(404)
      await owner.post("/v1/portfolio/publish", { published: true })
      expect((await new Visitor().get(url)).body.hire).toEqual({
        enabled: true,
        intro: "Booking March",
      })

      // Throttle counters live in Redis across runs: fresh addresses each time.
      const net = 1 + Math.floor(Math.random() * 250)
      let ip = 0
      const send = async (
        extra: Record<string, unknown> = {},
        ageMs = 5000
      ) => {
        const v = new Visitor(
          `10.${net}.${Math.floor(Math.random() * 250)}.${++ip}`
        )
        const { token } = (await v.get(`${url}/hire-token`)).body
        const now = Date.now
        const at = Number(token.split(".")[0])
        vi.spyOn(Date, "now").mockReturnValue(at + ageMs)
        try {
          return await v.post(`${url}/hire`, {
            name: "Ko Aung",
            email: "aung@example.test",
            company: "Noodle House",
            message: "We need a new menu board for two shops.",
            budget: "medium",
            token,
            ...extra,
          })
        } finally {
          Date.now = now
          vi.restoreAllMocks()
          vi.spyOn(mail, "send").mockImplementation(
            async (m) => void sent.push(m)
          )
        }
      }
      const inbox = async () =>
        (await owner.get("/v1/portfolio/inquiries")).body.items

      sent.length = 0
      // Too fast, a filled honeypot, a forged token: 202, but nothing kept.
      expect((await send({}, 500)).status).toBe(202)
      expect((await send({ website: "http://spam.test" })).status).toBe(202)
      expect((await send({ token: "1.forged" })).status).toBe(202)
      expect(await inbox()).toEqual([])
      expect(sent).toEqual([])

      // A real one: kept, and the owner hears (replies go to the sender).
      expect((await send()).status).toBe(202)
      const [inquiry] = await inbox()
      expect(inquiry).toMatchObject({
        name: "Ko Aung",
        company: "Noodle House",
        budget: "medium",
        status: "new",
      })
      expect(sent[0]).toMatchObject({
        subject: "Ko Aung wants to hire you",
        replyTo: "aung@example.test",
      })
      expect((await owner.get("/v1/portfolio")).body.pending.inquiries).toBe(1)

      // Converting makes a client that remembers where it came from.
      const converted = (
        await owner.post(`/v1/portfolio/inquiries/${inquiry.id}/convert`)
      ).body
      expect(converted.status).toBe("converted")
      const client = (await owner.get(`/v1/clients/${converted.clientId}`)).body
      expect(client).toMatchObject({
        name: "Noodle House",
        email: "aung@example.test",
      })
      expect(client.notes).toContain("Contact: Ko Aung")

      // A full day: the rest are dropped.
      await t.db.insert(portfolioInquiries).values(
        Array.from({ length: 20 }, (_, i) => ({
          workspaceId: ws.id,
          name: `Bot ${i}`,
          email: `bot${i}@example.test`,
          message: "Spam spam spam spam",
        }))
      )
      expect((await send({ name: "One too many" })).status).toBe(202)
      expect(
        (await inbox()).some((i: { name: string }) => i.name === "One too many")
      ).toBe(false)

      // Turned off: the form goes away.
      await owner.put("/v1/portfolio", { hireEnabled: false })
      expect((await new Visitor().get(`${url}/hire-token`)).status).toBe(404)
      const page = (
        await t.db
          .select({ hire: portfolioPages.hireEnabled })
          .from(portfolioPages)
          .where(eq(portfolioPages.workspaceId, ws.id))
      )[0]
      expect(page?.hire).toBe(false)
    } finally {
      spy.mockRestore()
      vi.restoreAllMocks()
    }
  })
})

describe("portfolio logo", () => {
  /** A tiny valid PNG (1x1). */
  const png = (() => {
    const chunk = (type: string, data: Buffer) => {
      const td = Buffer.concat([Buffer.from(type), data])
      const len = Buffer.alloc(4)
      len.writeUInt32BE(data.length)
      const crc = Buffer.alloc(4)
      crc.writeUInt32BE(zlib.crc32(td) >>> 0)
      return Buffer.concat([len, td, crc])
    }
    const ihdr = Buffer.alloc(13)
    ihdr.writeUInt32BE(1, 0)
    ihdr.writeUInt32BE(1, 4)
    ihdr.set([8, 6, 0, 0, 0], 8)
    return Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", ihdr),
      chunk("IDAT", zlib.deflateSync(Buffer.from([0, 0x40, 0x80, 0x40, 0xff]))),
      chunk("IEND", Buffer.alloc(0)),
    ])
  })()

  it("serves the logo so other origins (the web page, previews) can show it", async () => {
    const owner = new Client(t)
    await owner.signUp("Logo Owner")
    const ws = await owner.createWorkspace("Logo Studio")
    await t.db
      .update(workspaceSubscriptions)
      .set({ planKey: "pro" })
      .where(eq(workspaceSubscriptions.workspaceId, ws.id))
    const boundary = "----billleaf-test"
    const upload = await t.app.inject({
      method: "PUT",
      url: "/v1/workspace/logo",
      headers: {
        ...owner.headers(),
        "content-type": `multipart/form-data; boundary=${boundary}`,
      },
      payload: Buffer.concat([
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="logo.png"\r\nContent-Type: image/png\r\n\r\n`
        ),
        png,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]),
    })
    expect(upload.statusCode).toBe(200)
    const handle = `logo-${Date.now().toString(36)}`
    await owner.put("/v1/portfolio", { handle })
    await owner.post("/v1/portfolio/publish", { published: true })

    const res = await t.app.inject({
      method: "GET",
      url: `/v1/public/portfolio/${handle}/logo`,
    })
    expect(res.statusCode).toBe(200)
    expect(res.headers["content-type"]).toBe("image/png")
    expect(res.headers["cross-origin-resource-policy"]).toBe("cross-origin")
  })
})

describe("portfolio analytics and Turnstile", () => {
  const ua =
    "Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/158 Safari/537.36"
  const beacon = (handle: string, kind: string, ip: string, userAgent = ua) =>
    t.app.inject({
      method: "POST",
      url: `/v1/public/portfolio/${handle}/event`,
      remoteAddress: ip,
      headers: { "content-type": "application/json", "user-agent": userAgent },
      payload: JSON.stringify({ kind }),
    })
  const rnd = () => Math.floor(Math.random() * 250)

  it("counts views and visitors per day, without cookies or bots", async () => {
    const owner = new Client(t)
    await owner.signUp("Stats Owner")
    await owner.createWorkspace("Stats Studio")
    const handle = `stats-${Date.now().toString(36)}`
    await owner.put("/v1/portfolio", { handle })

    // Unpublished: nothing counts, and the answer is the same.
    const a = `10.50.${rnd()}.${rnd()}`
    expect((await beacon(handle, "view", a)).statusCode).toBe(204)
    await owner.post("/v1/portfolio/publish", { published: true })

    const b = `10.51.${rnd()}.${rnd()}`
    await beacon(handle, "view", a)
    await beacon(handle, "view", a) // same visitor again
    await beacon(handle, "view", b) // another visitor
    await beacon(handle, "view", b, "WhatsApp/2.23 (link preview)") // a bot
    await beacon(handle, "hire_open", b)
    expect((await beacon(handle, "nonsense", b)).statusCode).toBe(422)

    const stats = (await owner.get("/v1/portfolio/analytics?days=7")).body
    expect(stats.days).toHaveLength(7)
    expect(stats.totals).toEqual({
      views: 3,
      visitors: 2,
      hireOpens: 1,
      hireRequests: 0,
    })
    const today = new Date().toISOString().slice(0, 10)
    expect(stats.days.at(-1)).toMatchObject({ day: today, views: 3 })
    // No set-cookie on the beacon.
    expect(
      (await beacon(handle, "view", a)).headers["set-cookie"]
    ).toBeUndefined()

    // Not for other people.
    const outsider = new Client(t)
    await outsider.signUp("Stats Outsider")
    await outsider.createWorkspace("Elsewhere")
    expect(
      (await outsider.get("/v1/portfolio/analytics")).body.totals.views
    ).toBe(0)
  })

  it("verifies Turnstile on Hire me when it's switched on", async () => {
    const env = t.app.get<Env>(ENV)
    const before = {
      site: env.TURNSTILE_SITE_KEY,
      secret: env.TURNSTILE_SECRET_KEY,
    }
    const mail = t.app.get(MailService)
    const mailSpy = vi.spyOn(mail, "send").mockResolvedValue(undefined as never)
    const realFetch = globalThis.fetch
    let verdict: Response | Error = new Response("{}")
    const calls: URLSearchParams[] = []
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input, init) => {
        if (String(input).includes("challenges.cloudflare.com")) {
          calls.push(new URLSearchParams(String(init?.body)))
          if (verdict instanceof Error) throw verdict
          return verdict
        }
        return realFetch(input, init)
      })
    try {
      Object.assign(env, {
        TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
        TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
      })
      const owner = new Client(t)
      await owner.signUp("Turnstile Owner")
      await owner.createWorkspace("Turnstile Studio")
      const handle = `ts-${Date.now().toString(36)}`
      await owner.put("/v1/portfolio", { handle })
      await owner.post("/v1/portfolio/publish", { published: true })
      const url = `/v1/public/portfolio/${handle}`

      let n = 0
      const send = async (turnstile?: string) => {
        const ip = `10.60.${rnd()}.${++n}`
        const tok = (
          await t.app.inject({
            method: "GET",
            url: `${url}/hire-token`,
            remoteAddress: ip,
          })
        ).json()
        expect(tok.turnstileSiteKey).toBe("1x00000000000000000000AA")
        const at = Number(tok.token.split(".")[0])
        const now = Date.now
        vi.spyOn(Date, "now").mockReturnValue(at + 5000)
        try {
          return await t.app.inject({
            method: "POST",
            url: `${url}/hire`,
            remoteAddress: ip,
            headers: { "content-type": "application/json" },
            payload: JSON.stringify({
              name: `Lead ${n}`,
              email: `lead${n}@example.test`,
              message: "We would like a new website please.",
              token: tok.token,
              ...(turnstile ? { turnstile } : {}),
            }),
          })
        } finally {
          Date.now = now
        }
      }
      const names = async () =>
        (await owner.get("/v1/portfolio/inquiries")).body.items.map(
          (i: { name: string }) => i.name
        )
      const ok = (body: object) =>
        new Response(JSON.stringify(body), {
          headers: { "content-type": "application/json" },
        })

      // No token: dropped.
      expect((await send()).statusCode).toBe(202)
      // Cloudflare says no: dropped.
      verdict = ok({
        success: false,
        "error-codes": ["invalid-input-response"],
      })
      expect((await send("XXXX.DUMMY.TOKEN.XXXX")).statusCode).toBe(202)
      // A pass for another action: dropped.
      verdict = ok({ success: true, action: "login", hostname: "localhost" })
      await send("tok")
      expect(await names()).toEqual([])
      // A pass: kept, and the secret, token and IP went to siteverify.
      verdict = ok({ success: true, action: "hire", hostname: "localhost" })
      await send("good-token")
      expect(await names()).toEqual(["Lead 4"])
      expect(calls.at(-1)?.get("response")).toBe("good-token")
      expect(calls.at(-1)?.get("secret")).toBe(
        "1x0000000000000000000000000000000AA"
      )
      expect(calls.at(-1)?.get("remoteip")).toMatch(/^10\.60\./)
      // Cloudflare unreachable: kept (the other checks still apply).
      verdict = new Error("network down")
      await send("any")
      expect(await names()).toContain("Lead 5")

      // Kept requests show in the page's counts.
      expect(
        (await owner.get("/v1/portfolio/analytics?days=7")).body.totals
          .hireRequests
      ).toBe(2)
    } finally {
      Object.assign(env, {
        TURNSTILE_SITE_KEY: before.site,
        TURNSTILE_SECRET_KEY: before.secret,
      })
      fetchSpy.mockRestore()
      mailSpy.mockRestore()
      vi.restoreAllMocks()
    }
  })
})

describe("portfolio yearly recap", () => {
  it("sums up the year on the page in season and emails it once", async () => {
    const mail = t.app.get(MailService)
    const sent: any[] = []
    const spy = vi
      .spyOn(mail, "send")
      .mockImplementation(async (m) => void sent.push(m))
    try {
      const owner = new Client(t)
      await owner.signUp("Recap Owner")
      const ws = await owner.createWorkspace("Recap Studio")
      const handle = `recap-${Date.now().toString(36)}`
      await owner.put("/v1/portfolio", { handle })
      const client = (await owner.post("/v1/clients", { name: "Year Client" }))
        .body
      const invoice = (
        await owner.post("/v1/invoices", {
          clientId: client.id,
          lines: [{ description: "Work", quantity: 1, unitPrice: 10_000 }],
        })
      ).body
      await owner.post(`/v1/invoices/${invoice.id}/issue`)
      await owner.post(`/v1/invoices/${invoice.id}/payments`, {
        amount: 10_000,
      })
      await owner.post("/v1/portfolio/publish", { published: true })

      // Paid this year: it counts towards this year's points.
      const [snap] = await t.db
        .select({ yearPoints: portfolioSnapshots.yearPoints })
        .from(portfolioSnapshots)
        .where(eq(portfolioSnapshots.workspaceId, ws.id))
      expect(snap?.yearPoints).toBe(35)

      const year = new Date().getUTCFullYear()
      const cls = t.app.get(ClsService)
      const svc = t.app.get(PortfolioService)
      const inWorkspace = <T>(fn: () => Promise<T>) =>
        cls.run(async () => {
          cls.set("workspaceId", ws.id)
          return fn()
        })

      // In season (December 1st onwards), the public page has the recap.
      const dec = new Date(Date.UTC(year, 11, 15))
      const recap = await inWorkspace(() => svc.recapForNow(dec))
      expect(recap).toMatchObject({
        year,
        startLevel: 1,
        startLevelName: "Seed I",
        endLevelName: "Seed III",
        clientsBand: "1+",
        hoursBand: null,
        rankBand: null,
      })
      expect(recap!.tiers.map((t) => `${t.key}:${t.tierName}`)).toEqual([
        "clients:Bronze",
        "invoices:Bronze",
      ])
      // Out of season, nothing.
      expect(
        await inWorkspace(() => svc.recapForNow(new Date(Date.UTC(year, 5, 1))))
      ).toBeNull()

      // On 1 January: one email per workspace and year.
      sent.length = 0
      const jan = new Date(Date.UTC(year + 1, 0, 1, 9))
      expect(await inWorkspace(() => svc.emailRecap(year, jan))).toBe(true)
      expect(await inWorkspace(() => svc.emailRecap(year, jan))).toBe(false)
      expect(sent).toHaveLength(1)
      expect(sent[0].subject).toBe(`Recap Studio's ${year} on Billleaf`)
      expect(sent[0].text).toContain(`/p/${handle}/recap-image`)
      // Never money in it.
      expect(sent[0].text).not.toContain("10000")
      expect(sent[0].text).not.toContain("100.00")
    } finally {
      spy.mockRestore()
    }
  })
})

describe("portfolio ranking", () => {
  /** Opted-in, published pages in `category` with these year points. */
  const others = async (category: string, points: number[]) => {
    const tag = Math.random().toString(36).slice(2, 8)
    const orgs = await t.db
      .insert(organization)
      .values(
        points.map((_, i) => ({
          name: `Rival ${tag} ${i}`,
          slug: `rival-${tag}-${i}`,
        }))
      )
      .returning({ id: organization.id })
    await t.db.insert(portfolioPages).values(
      orgs.map((o, i) => ({
        workspaceId: o.id,
        handle: `rival-${tag}-${i}`,
        published: true,
        ranked: true,
        category,
        blocks: [{ key: "leaf", enabled: true }],
      }))
    )
    await t.db.insert(portfolioSnapshots).values(
      orgs.map((o, i) => ({
        workspaceId: o.id,
        points: points[i]!,
        stage: 1,
        yearPoints: points[i]!,
        stats: { clients: null, hours: null, onTimeRate: null, since: 2026 },
      }))
    )
    return orgs.map((o) => o.id)
  }

  it("shows a band only to opted-in pages, with enough members, in the top 25%", async () => {
    // A category of its own, so other tests' pages don't count.
    const category = "consulting"
    await t.db
      .update(portfolioPages)
      .set({ ranked: false })
      .where(eq(portfolioPages.category, category))

    const owner = new Client(t)
    await owner.signUp("Ranked Owner")
    const ws = await owner.createWorkspace("Ranked Studio")
    const handle = `ranked-${Date.now().toString(36)}`
    await owner.put("/v1/portfolio", { handle })
    // Joining needs a category.
    const noCategory = await owner.put("/v1/portfolio", { ranked: true })
    expect(noCategory.status).toBe(400)
    expect(noCategory.body.code).toBe("portfolio_category_required")
    await owner.put("/v1/portfolio", { category, ranked: true })
    await owner.post("/v1/portfolio/publish", { published: true })
    await t.db
      .update(portfolioSnapshots)
      .set({ yearPoints: 1000 })
      .where(eq(portfolioSnapshots.workspaceId, ws.id))

    const svc = t.app.get(PortfolioService)
    const leaf = async () =>
      (
        await t.app.inject({
          method: "GET",
          url: `/v1/public/portfolio/${handle}`,
        })
      ).json().leaf

    // 19 members (us and 18 others): not enough to rank anyone.
    await others(
      category,
      Array.from({ length: 18 }, (_, i) => 100 + i)
    )
    await svc.rankAll()
    expect((await leaf()).rank).toBeNull()

    // 20: first of 20 is the top 5%.
    const more = await others(category, [50])
    await svc.rankAll()
    expect((await leaf()).rank).toEqual({
      band: "Top 5%",
      category: "Consulting",
      year: new Date().getUTCFullYear(),
    })
    // The last of 20 gets nothing (never "bottom").
    const [last] = await t.db
      .select({ band: portfolioSnapshots.rankBand })
      .from(portfolioSnapshots)
      .where(eq(portfolioSnapshots.workspaceId, more[0]!))
    expect(last?.band).toBeNull()
    // The owner's settings see the same rank; never the position or points
    // on the public page.
    const page = (
      await t.app.inject({
        method: "GET",
        url: `/v1/public/portfolio/${handle}`,
      })
    ).body
    expect(page).not.toContain("yearPoints")
    expect(page).not.toContain("1000")

    // Opting out takes it off at once and out of the next ranking.
    await owner.put("/v1/portfolio", { ranked: false })
    expect((await leaf()).rank).toBeNull()
    await svc.rankAll()
    const [mine] = await t.db
      .select({ band: portfolioSnapshots.rankBand })
      .from(portfolioSnapshots)
      .where(eq(portfolioSnapshots.workspaceId, ws.id))
    expect(mine?.band).toBeNull()
  })
})
