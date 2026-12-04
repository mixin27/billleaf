import { portalTokens } from "@workspace/db"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import { MailService } from "../../src/mail/mail.service.js"
import { newPortalToken } from "../../src/modules/portal/portal-tokens.js"
import { Client, startApp, type TestApp } from "./harness.js"

let t: TestApp
const sent: { to: string; subject: string }[] = []

beforeAll(async () => {
  t = await startApp()
  vi.spyOn(t.app.get(MailService), "send").mockImplementation(
    async (m) => void sent.push(m as never)
  )
})

afterAll(async () => {
  await t?.close()
})

async function setup(name: string) {
  const owner = new Client(t)
  await owner.signUp(`${name} Owner`)
  const ws = await owner.createWorkspace(name)
  const client = (
    await owner.post("/v1/clients", {
      name: "Deposit Co",
      email: "deposit@client.test",
      currency: "USD",
    })
  ).body
  const quote = async (deposit: unknown) => {
    const q = await owner.post("/v1/quotes", {
      clientId: client.id,
      lines: [{ description: "Website", quantity: 1, unitPrice: 100_000 }],
      deposit,
    })
    expect(q.status).toBe(201)
    await owner.post(`/v1/quotes/${q.body.id}/send`)
    return q.body
  }
  return { owner, ws, client, quote }
}

describe("deposits on quotes (ADR-0029)", () => {
  it("accepting makes a draft deposit invoice; its payment comes off the final invoice", async () => {
    const { owner, quote } = await setup("Deposit")

    const q = await quote({ type: "percent", value: 5_000 })
    expect(q).toMatchObject({
      deposit: { type: "percent", value: 5_000 },
      depositAmount: 50_000,
    })
    // The deposit follows the total when a draft changes.
    const draft = await owner.post("/v1/quotes", {
      clientId: q.clientId,
      lines: [{ description: "Logo", quantity: 1, unitPrice: 10_000 }],
      deposit: { type: "amount", value: 3_000 },
    })
    const edited = await owner.patch(`/v1/quotes/${draft.body.id}`, {
      lines: [{ description: "Logo", quantity: 1, unitPrice: 2_000 }],
    })
    expect(edited.body.depositAmount).toBe(2_000)
    expect(
      (await owner.patch(`/v1/quotes/${draft.body.id}`, { deposit: null })).body
    ).toMatchObject({ deposit: null, depositAmount: 0 })

    // Accept → a draft deposit invoice for half.
    const accepted = (await owner.post(`/v1/quotes/${q.id}/accept`)).body
    expect(accepted.depositInvoiceId).toBeTruthy()
    const dep = (await owner.get(`/v1/invoices/${accepted.depositInvoiceId}`))
      .body
    expect(dep).toMatchObject({
      kind: "deposit",
      status: "draft",
      quoteId: q.id,
      total: 50_000,
      currency: "USD",
    })
    expect(dep.lines[0].description).toContain("Deposit (50%)")

    // The client pays it: credit, not yet used.
    await owner.post(`/v1/invoices/${dep.id}/issue`)
    await owner.post(`/v1/invoices/${dep.id}/payments`, { amount: 50_000 })

    // The final invoice (one per quote, besides the deposit) gets it on issue.
    const final = (await owner.post(`/v1/invoices/from-quote/${q.id}`)).body
    expect(final).toMatchObject({
      kind: "standard",
      total: 100_000,
      depositInvoice: { id: dep.id },
    })
    expect(
      (await owner.post(`/v1/invoices/from-quote/${q.id}`)).body.code
    ).toBe("quote_already_converted")
    const issued = (await owner.post(`/v1/invoices/${final.id}/issue`)).body
    expect(issued).toMatchObject({
      amountApplied: 50_000,
      amountPaid: 0,
      amountDue: 50_000,
    })
    const credit = (await owner.get(`/v1/clients/${q.clientId}/credit`)).body
    expect(credit.balances).toEqual([{ currency: "USD", amount: 0 }])

    // The quote links both invoices.
    expect((await owner.get(`/v1/quotes/${q.id}`)).body).toMatchObject({
      invoiceId: final.id,
      depositInvoiceId: dep.id,
    })

    // Quote and final invoice PDFs render.
    for (const url of [
      `/v1/quotes/${q.id}/pdf`,
      `/v1/invoices/${final.id}/pdf`,
    ])
      expect(
        (await t.app.inject({ method: "GET", url, headers: owner.headers() }))
          .statusCode
      ).toBe(200)
  })

  it("a quote without a deposit makes no deposit invoice", async () => {
    const { owner, quote } = await setup("No Deposit")
    const q = await quote(undefined)
    expect(q.depositAmount).toBe(0)
    const accepted = (await owner.post(`/v1/quotes/${q.id}/accept`)).body
    expect(accepted.depositInvoiceId).toBeNull()
  })

  it("the client accepts in the portal and the deposit invoice is issued and emailed", async () => {
    const { owner, ws, client, quote } = await setup("Auto Deposit")
    await owner.patch("/v1/workspace", { autoSendDepositInvoices: true })
    await owner.post("/v1/payment-accounts", {
      kind: "bank",
      label: "Bank",
      accountName: "Studio",
      accountNumber: "123456",
      currencies: ["USD"],
    })
    const q = await quote({ type: "amount", value: 20_000 })

    const { token, hash } = newPortalToken()
    await t.db.insert(portalTokens).values({
      workspaceId: ws.id,
      clientId: client.id,
      email: "deposit@client.test",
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
    const cookie = String(session.headers["set-cookie"]).split(";")[0]!
    const portal = {
      origin: "http://localhost:3000",
      cookie,
      "content-type": "application/json",
    }
    const base = `/v1/portal/${encodeURIComponent(ws.slug)}`
    const view = JSON.parse(
      (
        await t.app.inject({
          method: "GET",
          url: `${base}/quotes/${q.id}`,
          headers: portal,
        })
      ).body
    )
    expect(view).toMatchObject({
      depositAmount: 20_000,
      deposit: { type: "amount" },
    })

    sent.length = 0
    const accept = await t.app.inject({
      method: "POST",
      url: `${base}/quotes/${q.id}/accept`,
      headers: portal,
      payload: JSON.stringify({ name: "Dana Client" }),
    })
    expect(accept.statusCode).toBe(200)

    const after = (await owner.get(`/v1/quotes/${q.id}`)).body
    const dep = (await owner.get(`/v1/invoices/${after.depositInvoiceId}`)).body
    expect(dep).toMatchObject({
      kind: "deposit",
      status: "issued",
      total: 20_000,
    })
    expect(dep.number).toBeTruthy()
    expect(dep.lastSentTo).toBe("deposit@client.test")
    expect(sent.some((m) => m.to === "deposit@client.test")).toBe(true)

    // The client sees it in their invoices.
    const list = JSON.parse(
      (
        await t.app.inject({
          method: "GET",
          url: `${base}/invoices`,
          headers: portal,
        })
      ).body
    )
    expect(list.items.map((i: { id: string }) => i.id)).toContain(dep.id)
  })
})
