import { files, receiptScans } from "@workspace/db"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { ScannedFiles } from "../../src/modules/files/scanned-files.service.js"
import {
  type FakeReceiptScanner,
  RECEIPT_SCANNER,
} from "../../src/modules/receipt-scan/receipt-scanner.js"
import { Client, startApp, type TestApp } from "./harness.js"

let t: TestApp

beforeAll(async () => {
  t = await startApp()
})

afterAll(async () => {
  await t?.close()
})

// A PNG by its signature (the server sniffs the type; the fake scanner
// doesn't read pixels).
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 1),
])

async function upload(client: Client, url: string, body = PNG) {
  const boundary = "----billleaf-scan"
  const payload = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="receipt.png"\r\nContent-Type: image/png\r\n\r\n`
    ),
    body,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ])
  const res = await t.app.inject({
    method: "POST",
    url,
    headers: {
      ...client.headers(),
      "content-type": `multipart/form-data; boundary=${boundary}`,
    },
    payload,
  })
  return { status: res.statusCode, body: JSON.parse(res.body) }
}

describe("receipt scanning", () => {
  it("scans, attaches on save, counts toward the plan, and sweeps leftovers", async () => {
    const owner = new Client(t)
    await owner.signUp("Scanner")
    await owner.createWorkspace("Scan Shop")
    await owner.patch("/v1/workspace", { defaultCurrency: "MMK" })
    const fake = t.app.get<FakeReceiptScanner>(RECEIPT_SCANNER)

    expect((await owner.get("/v1/receipt-scan")).body).toEqual({
      enabled: true,
      limit: 5,
      used: 0,
      scansLeft: 5,
    })

    // Expense: fields matched to the workspace's categories.
    const categories = (await owner.get("/v1/expense-categories")).body.items
    const scan = await upload(owner, "/v1/expenses/receipt-scan")
    expect(scan.status).toBe(201)
    expect(scan.body).toMatchObject({
      filename: "receipt.png",
      fields: {
        vendor: "City Mart",
        date: "2026-12-01",
        amount: 1_250_000,
        taxAmount: 50_000,
        currency: "MMK",
        categoryId: categories[0].id,
      },
      warnings: [],
      scansLeft: 4,
    })

    const created = await owner.post("/v1/expenses", {
      spentOn: "2026-12-01",
      amount: 1_250_000,
      vendor: "City Mart",
      receiptFileId: scan.body.fileId,
    })
    expect(created.status).toBe(201)
    expect(created.body.receipt).toMatchObject({ filename: "receipt.png" })

    // A file can be claimed once, and only a scan's file.
    const again = await owner.post("/v1/expenses", {
      spentOn: "2026-12-01",
      amount: 100,
      receiptFileId: scan.body.fileId,
    })
    expect(again.status).toBe(400)
    expect(again.body.code).toBe("scan_file_unavailable")

    // Cashbook: the book's currency, categories and modes.
    const book = (await owner.post("/v1/cashbooks", { name: "Shop" })).body
    const bookUrl = `/v1/cashbooks/${book.id}`
    const cbScan = await upload(owner, `${bookUrl}/receipt-scan`)
    expect(cbScan.status).toBe(201)
    expect(cbScan.body.fields).toMatchObject({
      amount: 1_250_000,
      modeName: "Cash",
    })
    // A cashbook file can't become an expense receipt.
    const wrongKind = await owner.post("/v1/expenses", {
      spentOn: "2026-12-01",
      amount: 100,
      receiptFileId: cbScan.body.fileId,
    })
    expect(wrongKind.body.code).toBe("scan_file_unavailable")
    const entry = await owner.post(`${bookUrl}/entries`, {
      type: "out",
      amount: cbScan.body.fields.amount,
      modeId: cbScan.body.fields.modeId,
      attachmentFileIds: [cbScan.body.fileId],
    })
    expect(entry.status).toBe(201)
    expect(entry.body.attachments).toHaveLength(1)

    // A failed read keeps the file and doesn't count.
    fake.next = () => {
      throw new Error("model unavailable")
    }
    const failed = await upload(owner, "/v1/expenses/receipt-scan")
    expect(failed.status).toBe(201)
    expect(failed.body.fields.amount).toBeNull()
    expect(failed.body.warnings[0].code).toBe("unclear")
    expect(failed.body.scansLeft).toBe(3)

    // Another currency is flagged.
    fake.next = (input) => ({
      is_receipt: true,
      legibility: "clear",
      vendor: "Bangkok Shop",
      date: null,
      total: "99.50",
      tax: null,
      currency: "THB",
      payment_method: null,
      reference: null,
      description: null,
      category: input.categories[0] ?? null,
      payment_mode: null,
    })
    const thb = await upload(owner, "/v1/expenses/receipt-scan")
    expect(thb.body.fields).toMatchObject({ amount: 9950, currency: "THB" })
    expect(thb.body.warnings.map((w: { code: string }) => w.code)).toEqual([
      "currency_mismatch",
    ])

    // Free plan: 5 a month.
    await upload(owner, "/v1/expenses/receipt-scan")
    const last = await upload(owner, "/v1/expenses/receipt-scan")
    expect(last.body.scansLeft).toBe(0)
    const over = await upload(owner, "/v1/expenses/receipt-scan")
    expect(over.status).toBe(403)
    expect(over.body.code).toBe("plan_limit_reached")

    // Not a PNG/JPEG/PDF.
    const bad = await upload(
      owner,
      "/v1/expenses/receipt-scan",
      Buffer.from("hello")
    )
    expect([400, 403]).toContain(bad.status)

    // The daily sweep removes old, unattached scan files only.
    const old = new Date(Date.now() - 25 * 60 * 60 * 1000)
    const scanned = await t.db
      .select({ fileId: receiptScans.fileId })
      .from(receiptScans)
      .where(eq(receiptScans.workspaceId, owner.workspaceId!))
    for (const s of scanned)
      await t.db
        .update(files)
        .set({ createdAt: old })
        .where(eq(files.id, s.fileId!))
    await t.app.get(ScannedFiles).sweep()
    const left = await t.db
      .select({ id: files.id })
      .from(files)
      .where(eq(files.workspaceId, owner.workspaceId!))
    expect(left.map((f) => f.id).sort()).toEqual(
      [scan.body.fileId, cbScan.body.fileId].sort()
    )
  })

  it("hides books you have no role in", async () => {
    const owner = new Client(t)
    await owner.signUp("Owner Two")
    await owner.createWorkspace("Two")
    const res = await upload(
      owner,
      "/v1/cashbooks/00000000-0000-4000-8000-000000000000/receipt-scan"
    )
    expect(res.status).toBe(404)
  })
})
