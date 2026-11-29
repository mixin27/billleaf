import { describe, expect, it } from "vitest"

import { type ExpenseDraft, expensePatch } from "./expense-patch"

const original = {
  spentOn: "2026-11-20",
  amount: 150000,
  vendor: "City Mart",
  description: null,
  categoryId: "cat-1",
  paymentMethod: "card" as const,
  invoiceId: null,
}
const same: ExpenseDraft = {
  spentOn: original.spentOn,
  amount: original.amount,
  vendor: original.vendor,
  description: original.description,
  categoryId: original.categoryId,
  paymentMethod: original.paymentMethod,
}

describe("expensePatch", () => {
  it("sends nothing when nothing changed", () => {
    expect(expensePatch(original, same)).toEqual({})
  })

  it("sends only what changed", () => {
    expect(
      expensePatch(original, {
        ...same,
        amount: 160000,
        vendor: null,
        description: "Team lunch",
      })
    ).toEqual({ amount: 160000, vendor: null, description: "Team lunch" })
  })

  it("never sends the amount of an invoiced expense", () => {
    const invoiced = { ...original, invoiceId: "inv-1" }
    expect(
      expensePatch(invoiced, {
        ...same,
        amount: 1,
        categoryId: null,
        paymentMethod: "cash",
      })
    ).toEqual({ categoryId: null, paymentMethod: "cash" })
  })
})
