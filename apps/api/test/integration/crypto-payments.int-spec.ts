import zlib from "node:zlib"

import { portalTokens } from "@workspace/db"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import { MailService } from "../../src/mail/mail.service.js"
import { newPortalToken } from "../../src/modules/portal/portal-tokens.js"
import { Client, startApp, type TestApp } from "./harness.js"

let t: TestApp

beforeAll(async () => {
  t = await startApp()
})

afterAll(async () => {
  await t?.close()
})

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

/** multipart body: text fields + a screenshot. */
const form = (fields: Record<string, string>) => {
  const b = "----billleaf-crypto"
  const parts: Buffer[] = []
  for (const [k, v] of Object.entries(fields))
    parts.push(
      Buffer.from(
        `--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`
      )
    )
  parts.push(
    Buffer.from(
      `--${b}\r\nContent-Disposition: form-data; name="file"; filename="shot.png"\r\nContent-Type: image/png\r\n\r\n`
    ),
    png,
    Buffer.from(`\r\n--${b}--\r\n`)
  )
  return {
    payload: Buffer.concat(parts),
    contentType: `multipart/form-data; boundary=${b}`,
  }
}

const ADDRESS = "TQ4xRn4fJ5Q3gT9qHnTGqgWwL3bQf1b2cD"
const TX = "ab".repeat(32)

describe("crypto wallets as a payment method (ADR-0027)", () => {
  it("lists a USDT wallet on the invoice, needs the tx hash, and records Crypto", async () => {
    const mail = t.app.get(MailService)
    const sent: { to: string; text: string }[] = []
    const spy = vi
      .spyOn(mail, "send")
      .mockImplementation(async (m) => void sent.push(m as never))
    try {
      const owner = new Client(t)
      await owner.signUp("Crypto Owner")
      const ws = await owner.createWorkspace("Crypto Studio")
      const client = (
        await owner.post("/v1/clients", {
          name: "Coin Co",
          email: "coin@client.test",
        })
      ).body

      // The wallet needs its coin, network and an address for that network.
      const bad = await owner.post("/v1/payment-accounts", {
        kind: "crypto",
        label: "USDT",
        asset: "usdt",
        network: "tron",
        accountNumber: "0x52908400098527886E0F7030069857D2E4169EE7",
      })
      expect(bad.status).toBe(422)
      expect(
        (
          await owner.post("/v1/payment-accounts", {
            kind: "crypto",
            label: "USDT",
            accountNumber: ADDRESS,
          })
        ).status
      ).toBe(422)
      const wallet = await owner.post("/v1/payment-accounts", {
        kind: "crypto",
        label: "USDT (TRC20)",
        asset: "usdt",
        network: "tron",
        accountNumber: ADDRESS,
        currencies: ["USD"],
      })
      expect(wallet.status).toBe(201)
      expect(wallet.body).toMatchObject({ asset: "USDT", network: "tron" })

      // The invoice email says what to send and where.
      const invoice = (
        await owner.post("/v1/invoices", {
          clientId: client.id,
          lines: [{ description: "Work", quantity: 1, unitPrice: 50_000 }],
        })
      ).body
      await owner.post(`/v1/invoices/${invoice.id}/issue`)
      sent.length = 0
      await owner.post(`/v1/invoices/${invoice.id}/send`, {})
      const email = sent.find((m) => m.to === "coin@client.test")!.text
      expect(email).toContain(
        "Send the equivalent in USDT on TRON (TRC20) (amount due in USD)"
      )
      expect(email).toContain("1 USDT ≈ 1 USD")
      expect(email).toContain(`Address: ${ADDRESS}`)
      expect(
        (
          await t.app.inject({
            method: "GET",
            url: `/v1/invoices/${invoice.id}/pdf`,
            headers: owner.headers(),
          })
        ).statusCode
      ).toBe(200)

      // The client sees the wallet in the portal.
      const { token, hash } = newPortalToken()
      await t.db.insert(portalTokens).values({
        workspaceId: ws.id,
        clientId: client.id,
        email: "coin@client.test",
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
      const view = JSON.parse(
        (
          await t.app.inject({
            method: "GET",
            url: `${base}/invoices/${invoice.id}`,
            headers: portal,
          })
        ).body
      )
      expect(view.paymentAccounts).toEqual([
        expect.objectContaining({
          kind: "crypto",
          asset: "USDT",
          network: "tron",
          accountNumber: ADDRESS,
        }),
      ])

      // A proof to the wallet needs the transaction hash, in TRON's format.
      const submit = (fields: Record<string, string>) => {
        const f = form({
          amount: "50000",
          paidOn: "2026-12-01",
          paymentAccountId: wallet.body.id,
          ...fields,
        })
        return t.app
          .inject({
            method: "POST",
            url: `${base}/invoices/${invoice.id}/payment-proofs`,
            headers: { ...portal, "content-type": f.contentType },
            payload: f.payload,
          })
          .then((r) => ({ status: r.statusCode, body: JSON.parse(r.body) }))
      }
      expect((await submit({})).body.code).toBe("tx_hash_required")
      expect((await submit({ reference: "0xabc" })).body.code).toBe(
        "tx_hash_invalid"
      )
      expect((await submit({ reference: TX })).status).toBe(201)

      // Confirmed: a Crypto payment with the hash as its reference.
      const proof = (await owner.get("/v1/payment-proofs?status=pending")).body
        .items[0]
      expect(proof).toMatchObject({
        paymentAccountKind: "crypto",
        reference: TX,
      })
      const confirmed = await owner.post(
        `/v1/payment-proofs/${proof.id}/confirm`,
        {}
      )
      const payment = (
        await owner.get(`/v1/payments/${confirmed.body.paymentId}`)
      ).body
      expect(payment).toMatchObject({ method: "crypto", reference: TX })
    } finally {
      spy.mockRestore()
    }
  })
})
