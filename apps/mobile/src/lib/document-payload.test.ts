import { describe, expect, it } from "vitest"

import type { DocumentDraft } from "@/stores/document-draft"

import { documentPayload, draftTotals } from "./document-payload"

const draft = (over: Partial<DocumentDraft> = {}): DocumentDraft => ({
  kind: "invoice",
  id: null,
  clientId: "c1",
  clientName: "Corner Cafe",
  currency: "USD",
  title: "  Menu board ",
  issueDate: "",
  endDate: "2026-12-31",
  notes: "",
  terms: "",
  lines: [
    { description: "Design", quantity: "2", unitPrice: "150,50", taxRate: "" },
    { description: "Print", quantity: "1", unitPrice: "40", taxRate: "10" },
  ],
  discount: { discountType: "percent", discountValue: "10" },
  deposit: { discountType: "none", discountValue: "" },
  taxBps: 0,
  dirty: true,
  ...over,
})

describe("documentPayload", () => {
  it("builds the API body, reading decimal commas", () => {
    const p = documentPayload(draft())
    expect(p.ok).toBe(true)
    if (!p.ok) return
    expect(p.body).toEqual({
      clientId: "c1",
      currency: "USD",
      title: "Menu board",
      dueDate: "2026-12-31",
      notes: null,
      terms: null,
      lines: [
        {
          description: "Design",
          quantity: 2,
          unitPrice: 30100 / 2,
          taxRateBps: 0,
        },
        {
          description: "Print",
          quantity: 1,
          unitPrice: 4000,
          taxRateBps: 1000,
        },
      ],
      discount: { type: "percent", value: 1000 },
    })
    // 301.00 + 40.00 = 341.00, less 10% = 306.90, plus 10% tax on 36.00
    expect(p.totals).toMatchObject({ subtotal: 34100, discountTotal: 3410 })
  })

  it("uses valid until for quotes", () => {
    const p = documentPayload(draft({ kind: "quote" }))
    expect(p.ok && p.body).toMatchObject({ validUntil: "2026-12-31" })
  })

  it("says what's missing", () => {
    expect(documentPayload(draft({ clientId: null }))).toEqual({
      ok: false,
      problem: "Pick a client",
    })
    expect(documentPayload(draft({ lines: [] }))).toMatchObject({ ok: false })
    expect(
      documentPayload(
        draft({
          lines: [
            { description: "", quantity: "1", unitPrice: "1", taxRate: "" },
          ],
        })
      )
    ).toMatchObject({ ok: false })
    expect(
      documentPayload(
        draft({ discount: { discountType: "percent", discountValue: "200" } })
      )
    ).toEqual({ ok: false, problem: "Check the discount" })
  })

  it("totals what can be read while typing", () => {
    const t = draftTotals(
      draft({
        discount: { discountType: "none", discountValue: "" },
        lines: [
          {
            description: "Design",
            quantity: "1",
            unitPrice: "100",
            taxRate: "",
          },
          { description: "", quantity: "1", unitPrice: "", taxRate: "" },
        ],
      })
    )
    expect(t.total).toBe(10000)
  })

  it("sends a quote's deposit, and refuses one it can't read", () => {
    const p = documentPayload(
      draft({
        kind: "quote",
        deposit: { discountType: "percent", discountValue: "50" },
      })
    )
    expect(p.ok && p.body.deposit).toEqual({ type: "percent", value: 5000 })
    const none = documentPayload(draft({ kind: "quote" }))
    expect(none.ok && none.body.deposit).toBeNull()
    expect(
      documentPayload(draft()).ok &&
        "deposit" in (documentPayload(draft()) as { body: object }).body
    ).toBe(false)
    expect(
      documentPayload(
        draft({
          kind: "quote",
          deposit: { discountType: "amount", discountValue: "abc" },
        })
      )
    ).toEqual({ ok: false, problem: "Check the deposit" })
  })
})
