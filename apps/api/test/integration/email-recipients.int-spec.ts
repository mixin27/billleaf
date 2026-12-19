import type { EmailMessage } from "@workspace/emails"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import { MailService } from "../../src/mail/mail.service.js"
import { Client, startApp, type TestApp } from "./harness.js"

let t: TestApp
const sent: EmailMessage[] = []

beforeAll(async () => {
  t = await startApp()
  vi.spyOn(t.app.get(MailService), "send").mockImplementation(
    async (m) => void sent.push(m)
  )
})

afterAll(async () => {
  await t?.close()
})

/** A workspace with one client (saved CC, two contacts) and an issued invoice. */
async function setup(name: string) {
  const owner = new Client(t)
  await owner.signUp(`${name} Owner`)
  await owner.createWorkspace(name)
  const client = (
    await owner.post("/v1/clients", {
      name: "Copy Co",
      email: "billing@copy.test",
      emailCc: ["accounts@copy.test", "Accounts@copy.test"],
      currency: "USD",
    })
  ).body
  const invoice = (
    await owner.post("/v1/invoices", {
      clientId: client.id,
      lines: [{ description: "Design", quantity: 1, unitPrice: 50_000 }],
    })
  ).body
  await owner.post(`/v1/invoices/${invoice.id}/issue`)
  sent.length = 0 // sign-up mail etc.
  return { owner, client, invoice }
}

describe("email CC and BCC", () => {
  it("saves a client's default CC (deduped) and the workspace's always-BCC", async () => {
    const { owner, client } = await setup("Defaults")
    expect(client.emailCc).toEqual(["accounts@copy.test"])

    const ws = await owner.patch("/v1/workspace", {
      emailBcc: ["me@studio.test"],
    })
    expect(ws.status).toBe(200)
    expect(ws.body.emailBcc).toEqual(["me@studio.test"])

    const bad = await owner.patch(`/v1/clients/${client.id}`, {
      emailCc: ["not-an-email"],
    })
    expect(bad.status).toBe(422)
  })

  it("applies the defaults when a send leaves CC/BCC out", async () => {
    const { owner, invoice } = await setup("Apply")
    await owner.patch("/v1/workspace", { emailBcc: ["me@studio.test"] })

    const res = await owner.post(`/v1/invoices/${invoice.id}/send`, {})
    expect(res.status).toBe(200)
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      to: "billing@copy.test",
      cc: ["accounts@copy.test"],
      bcc: ["me@studio.test"],
    })

    // The audit log records who it went to.
    const audit = await owner.get("/v1/audit?action=invoice.sent")
    expect(audit.body.items[0].metadata).toEqual({
      to: "billing@copy.test",
      cc: ["accounts@copy.test"],
      bcc: ["me@studio.test"],
    })
  })

  it("uses what the send gives: [] for none, deduped, never copying To", async () => {
    const { owner, invoice } = await setup("Override")
    await owner.patch("/v1/workspace", { emailBcc: ["me@studio.test"] })

    await owner.post(`/v1/invoices/${invoice.id}/send`, {
      to: "boss@copy.test",
      cc: ["BOSS@copy.test", "ops@copy.test", "ops@copy.test"],
      bcc: [],
    })
    const m = sent[0]!
    expect(m.to).toBe("boss@copy.test")
    expect(m.cc).toEqual(["ops@copy.test"])
    expect(m.bcc).toBeUndefined()

    // A BCC that's already CC'd goes once, as CC.
    await owner.post(`/v1/invoices/${invoice.id}/send`, {
      cc: ["ops@copy.test"],
      bcc: ["ops@copy.test", "me@studio.test"],
    })
    expect(sent[1]).toMatchObject({
      cc: ["ops@copy.test"],
      bcc: ["me@studio.test"],
    })
  })

  it("rejects more than 5 CC or invalid addresses", async () => {
    const { owner, invoice } = await setup("Limits")
    const six = Array.from({ length: 6 }, (_, i) => `p${i}@copy.test`)
    const tooMany = await owner.post(`/v1/invoices/${invoice.id}/send`, {
      cc: six,
    })
    expect(tooMany.status).toBe(422)
    const invalid = await owner.post(`/v1/invoices/${invoice.id}/send`, {
      bcc: ["nope"],
    })
    expect(invalid.status).toBe(422)
    expect(sent).toHaveLength(0)
  })

  it("quotes and receipts carry CC/BCC too", async () => {
    const { owner, client, invoice } = await setup("Others")
    await owner.patch("/v1/workspace", { emailBcc: ["me@studio.test"] })

    const quote = (
      await owner.post("/v1/quotes", {
        clientId: client.id,
        lines: [{ description: "Site", quantity: 1, unitPrice: 10_000 }],
      })
    ).body
    await owner.post(`/v1/quotes/${quote.id}/send`)
    const q = await owner.post(`/v1/quotes/${quote.id}/email`, {
      cc: ["pm@copy.test"],
    })
    expect(q.status).toBe(200)
    expect(sent.at(-1)).toMatchObject({
      to: "billing@copy.test",
      cc: ["pm@copy.test"],
      bcc: ["me@studio.test"],
    })

    const payment = (
      await owner.post(`/v1/invoices/${invoice.id}/payments`, {
        amount: 50_000,
      })
    ).body
    const r = await owner.post(`/v1/payments/${payment.id}/receipt/send`, {})
    expect(r.status).toBe(200)
    expect(sent.at(-1)).toMatchObject({
      subject: expect.stringContaining("Receipt"),
      cc: ["accounts@copy.test"],
      bcc: ["me@studio.test"],
    })
  })
})
