import { portalTokens } from "@workspace/db"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import { MailService } from "../../src/mail/mail.service.js"
import { newPortalToken } from "../../src/modules/portal/portal-tokens.js"
import { Client, startApp, type TestApp } from "./harness.js"

let t: TestApp

beforeAll(async () => {
  t = await startApp()
  vi.spyOn(t.app.get(MailService), "send").mockResolvedValue(undefined as never)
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
      name: "Retainer Co",
      email: "retainer@client.test",
      currency: "USD",
    })
  ).body
  const invoice = async (unitPrice: number) => {
    const inv = (
      await owner.post("/v1/invoices", {
        clientId: client.id,
        lines: [{ description: "Work", quantity: 1, unitPrice }],
      })
    ).body
    return (await owner.post(`/v1/invoices/${inv.id}/issue`)).body
  }
  const credit = async () =>
    (await owner.get(`/v1/clients/${client.id}/credit`)).body
  return { owner, ws, client, invoice, credit }
}

describe("client credit and retainers (ADR-0029)", () => {
  it("a paid retainer becomes credit that pays invoices, and the ledger stays consistent", async () => {
    const { owner, ws, client, invoice, credit } = await setup("Credit")

    // Request top-up → draft retainer invoice, issued and paid.
    const top = await owner.post(`/v1/clients/${client.id}/retainer-invoices`, {
      amount: 100_000,
    })
    expect(top.status).toBe(201)
    expect(top.body).toMatchObject({
      kind: "retainer",
      status: "draft",
      currency: "USD",
      total: 100_000,
    })
    await owner.post(`/v1/invoices/${top.body.id}/issue`)
    const pay = await owner.post(`/v1/invoices/${top.body.id}/payments`, {
      amount: 100_000,
    })
    expect(pay.status).toBe(201)
    expect((await credit()).balances).toEqual([
      { currency: "USD", amount: 100_000 },
    ])

    // Credit can't go on a retainer invoice, nor beyond the amount due.
    const other = await owner.post(
      `/v1/clients/${client.id}/retainer-invoices`,
      { amount: 5_000 }
    )
    await owner.post(`/v1/invoices/${other.body.id}/issue`)
    expect(
      (
        await owner.post(`/v1/invoices/${other.body.id}/apply-credit`, {
          amount: 1_000,
        })
      ).body.code
    ).toBe("invoice_kind_no_credit")

    const work = await invoice(30_000)
    expect(
      (
        await owner.post(`/v1/invoices/${work.id}/apply-credit`, {
          amount: 40_000,
        })
      ).body.code
    ).toBe("credit_exceeds_due")

    // Apply part, then the rest: paid without a payment.
    let applied = await owner.post(`/v1/invoices/${work.id}/apply-credit`, {
      amount: 10_000,
    })
    expect(applied.status).toBe(200)
    expect(applied.body).toMatchObject({
      amountApplied: 10_000,
      amountPaid: 0,
      amountDue: 20_000,
    })
    applied = await owner.post(`/v1/invoices/${work.id}/apply-credit`, {
      amount: 20_000,
    })
    expect(applied.body).toMatchObject({
      amountApplied: 30_000,
      amountDue: 0,
      displayStatus: "paid",
    })
    expect((await credit()).balances[0].amount).toBe(70_000)

    // A paid-by-credit invoice can't be voided while credit is on it.
    expect(
      (
        await owner.post(`/v1/invoices/${work.id}/void`, {
          reason: "Mistake",
        })
      ).body.code
    ).toBe("invoice_has_credit")

    // Recording a payment on top is refused: nothing is due.
    expect(
      (await owner.post(`/v1/invoices/${work.id}/payments`, { amount: 1 }))
        .status
    ).toBe(409)

    // The dashboard counts nothing as outstanding twice.
    const dash = (await owner.get("/v1/dashboard")).body
    const usd = dash.receivables.totals.find(
      (r: { currency: string }) => r.currency === "USD"
    )
    // Only the unpaid 5,000 retainer is open; the credit-paid invoice isn't.
    expect(usd.outstanding).toBe(5_000)

    // The funding payment can't be refunded while its credit is in use.
    const more = await invoice(80_000)
    await owner.post(`/v1/invoices/${more.id}/apply-credit`, {
      amount: 70_000,
    })
    const refund = await owner.post(`/v1/payments/${pay.body.id}/refund`, {
      reason: "Client asked",
    })
    expect(refund.status).toBe(409)
    expect(refund.body.code).toBe("credit_in_use")

    // Remove credit from both invoices → the refund goes through.
    const released = await owner.del(`/v1/invoices/${more.id}/credit`)
    expect(released.status).toBe(200)
    expect(released.body).toMatchObject({ amountApplied: 0, amountDue: 80_000 })
    await owner.del(`/v1/invoices/${work.id}/credit`)
    expect((await owner.del(`/v1/invoices/${work.id}/credit`)).body.code).toBe(
      "no_credit_applied"
    )
    expect(
      (
        await owner.post(`/v1/payments/${pay.body.id}/refund`, {
          reason: "Client asked",
        })
      ).status
    ).toBe(200)

    const after = await credit()
    expect(after.balances).toEqual([{ currency: "USD", amount: 0 }])
    expect(after.entries.map((e: { kind: string }) => e.kind)).toEqual([
      "reversed",
      "released",
      "released",
      "applied",
      "applied",
      "applied",
      "received",
    ])
    expect(after.entries[0]).toMatchObject({
      amount: -100_000,
      invoiceNumber: top.body.number ?? expect.any(String),
    })

    // Another workspace can't see this client's credit.
    const stranger = new Client(t)
    await stranger.signUp("Credit Stranger")
    await stranger.createWorkspace("Elsewhere")
    expect((await stranger.get(`/v1/clients/${client.id}/credit`)).status).toBe(
      404
    )
    expect(ws.id).toBeTruthy()
  })

  it("adjusts by hand, auto-applies on issue, and shows credit in the portal and PDF", async () => {
    const { owner, ws, client, invoice, credit } = await setup("Auto")

    expect(
      (
        await owner.post(`/v1/clients/${client.id}/credit/adjustments`, {
          currency: "USD",
          amount: 0,
          note: "x",
        })
      ).status
    ).toBe(422)
    const adj = await owner.post(
      `/v1/clients/${client.id}/credit/adjustments`,
      { currency: "USD", amount: 25_000, note: "Opening balance" }
    )
    expect(adj.status).toBe(201)
    expect(adj.body.balances).toEqual([{ currency: "USD", amount: 25_000 }])
    expect(adj.body.entries[0]).toMatchObject({
      kind: "adjustment",
      note: "Opening balance",
    })

    // Off by default: issuing uses no credit.
    const plain = await invoice(10_000)
    expect(plain.amountApplied).toBe(0)

    const on = await owner.patch(`/v1/clients/${client.id}`, {
      autoApplyCredit: true,
    })
    expect(on.body.autoApplyCredit).toBe(true)
    const auto = await invoice(40_000)
    expect(auto).toMatchObject({ amountApplied: 25_000, amountDue: 15_000 })
    expect((await credit()).balances[0].amount).toBe(0)

    // The PDF renders with the credit row.
    expect(
      (
        await t.app.inject({
          method: "GET",
          url: `/v1/invoices/${auto.id}/pdf`,
          headers: owner.headers(),
        })
      ).statusCode
    ).toBe(200)

    // A later adjustment shows up in the portal summary.
    await owner.post(`/v1/clients/${client.id}/credit/adjustments`, {
      currency: "USD",
      amount: 3_000,
      note: "Goodwill",
    })
    const { token, hash } = newPortalToken()
    await t.db.insert(portalTokens).values({
      workspaceId: ws.id,
      clientId: client.id,
      email: "retainer@client.test",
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
    const portal = { origin: "http://localhost:3000", cookie }
    const base = `/v1/portal/${encodeURIComponent(ws.slug)}`
    const me = JSON.parse(
      (
        await t.app.inject({
          method: "GET",
          url: `${base}/me`,
          headers: portal,
        })
      ).body
    )
    expect(me.summary.credit).toEqual([{ currency: "USD", amount: 3_000 }])
    const list = JSON.parse(
      (
        await t.app.inject({
          method: "GET",
          url: `${base}/invoices`,
          headers: portal,
        })
      ).body
    )
    const row = list.items.find((i: { id: string }) => i.id === auto.id)
    expect(row).toMatchObject({ amountApplied: 25_000, amountDue: 15_000 })
  })
})
