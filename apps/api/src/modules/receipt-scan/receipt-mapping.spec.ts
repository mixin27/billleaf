import { describe, expect, it } from "vitest"

import { decimalToMinor, mapReceipt, matchOption } from "./receipt-mapping.js"
import type { RawReceipt } from "./receipt-scanner.js"

const raw = (over: Partial<RawReceipt> = {}): RawReceipt => ({
  is_receipt: true,
  legibility: "clear",
  vendor: "City Mart",
  date: "2026-12-01",
  total: "12500",
  tax: "500",
  currency: "MMK",
  payment_method: "cash",
  reference: "R-1",
  description: "Snacks",
  category: "meals",
  payment_mode: null,
  ...over,
})

const categories = [
  { id: "c1", name: "Meals", archived: false },
  { id: "c2", name: "Old", archived: true },
]

describe("decimalToMinor", () => {
  it("converts decimal strings without floats", () => {
    expect(decimalToMinor("12.50", "USD")).toBe(1250)
    expect(decimalToMinor("12,500", "MMK")).toBe(1_250_000)
    expect(decimalToMinor("12500.00", "MMK")).toBe(1_250_000)
    expect(decimalToMinor("1500", "JPY")).toBe(1500)
    expect(decimalToMinor("0.105", "USD")).toBe(11)
  })
  it("rejects junk, zero and negatives", () => {
    for (const v of [null, "", "abc", "0", "-5", "1.2.3", "$5"])
      expect(decimalToMinor(v, "USD")).toBeNull()
  })
})

describe("matchOption", () => {
  it("matches case and spacing insensitively, active only", () => {
    expect(matchOption("  MEALS ", categories)?.id).toBe("c1")
    expect(matchOption("old", categories)).toBeNull()
    expect(matchOption("Travel", categories)).toBeNull()
  })
})

describe("mapReceipt", () => {
  it("maps a clear receipt", () => {
    const { fields, warnings } = mapReceipt(raw(), {
      categories,
      expectedCurrency: "MMK",
    })
    expect(fields).toMatchObject({
      vendor: "City Mart",
      date: "2026-12-01",
      amount: 1_250_000,
      taxAmount: 50_000,
      currency: "MMK",
      paymentMethod: "cash",
      categoryId: "c1",
      categoryName: "Meals",
    })
    expect(warnings).toEqual([])
  })

  it("warns on another currency and converts in that currency", () => {
    const { fields, warnings } = mapReceipt(
      raw({ total: "12.5", tax: null, currency: "usd" }),
      { categories, expectedCurrency: "MMK" }
    )
    expect(fields.amount).toBe(1250)
    expect(fields.currency).toBe("USD")
    expect(warnings.map((w) => w.code)).toEqual(["currency_mismatch"])
  })

  it("drops invalid values instead of guessing", () => {
    const { fields, warnings } = mapReceipt(
      raw({
        date: "2026-02-30",
        total: "about 5",
        tax: "999999",
        currency: "Ks",
        payment_method: "crypto" as never,
        category: "Groceries",
      }),
      { categories, expectedCurrency: "MMK" }
    )
    expect(fields).toMatchObject({
      date: null,
      amount: null,
      currency: null,
      paymentMethod: null,
      categoryId: null,
    })
    expect(warnings.map((w) => w.code)).toEqual(["unclear"])
  })

  it("drops a tax larger than the total", () => {
    const { fields } = mapReceipt(raw({ total: "100", tax: "200" }), {
      categories,
      expectedCurrency: "MMK",
    })
    expect(fields.taxAmount).toBeNull()
  })

  it("flags something that isn't a receipt", () => {
    const { warnings } = mapReceipt(
      raw({ is_receipt: false, legibility: "unreadable", total: null }),
      { categories, expectedCurrency: "MMK" }
    )
    expect(warnings.map((w) => w.code)).toEqual(["not_a_receipt"])
  })

  it("matches cashbook payment modes", () => {
    const { fields } = mapReceipt(raw({ payment_mode: "kbzpay" }), {
      categories,
      modes: [{ id: "m1", name: "KBZPay", archived: false }],
      expectedCurrency: "MMK",
    })
    expect(fields).toMatchObject({ modeId: "m1", modeName: "KBZPay" })
  })
})
