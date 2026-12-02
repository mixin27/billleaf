import { describe, expect, it } from "vitest"

import { canUse, quickActionsFor } from "./quick-actions"

const me = (permissions: string[], timeTracking = true) => ({
  permissions,
  plan: { features: { timeTracking } },
})
const keys = (a: { key: string }[]) => a.map((x) => x.key)

describe("quickActionsFor", () => {
  it("gives a cashier cash in and out, expenses and a new book", () => {
    expect(
      keys(
        quickActionsFor(
          me(["cashbook.create", "expense.create", "expense.read"]),
          null
        )
      )
    ).toEqual(["cashIn", "cashOut", "expense", "newBook"])
  })

  it("caps the defaults at eight", () => {
    const owner = me([
      "cashbook.create",
      "time.track",
      "time.approve",
      "expense.create",
      "invoice.read",
      "quote.read",
      "client.read",
    ])
    expect(quickActionsFor(owner, null)).toHaveLength(8)
  })

  it("keeps your order and drops what your role no longer allows", () => {
    expect(
      keys(quickActionsFor(me(["time.track"]), ["logTime", "cashIn", "timer"]))
    ).toEqual(["logTime", "timer"])
  })

  it("offers a new invoice to those who can create one", () => {
    expect(canUse("newInvoice", me(["invoice.read"]))).toBe(false)
    expect(
      keys(quickActionsFor(me(["invoice.read", "invoice.create"]), null))
    ).toEqual(["invoices", "newInvoice"])
  })

  it("offers invoicing time to those who can invoice and read time", () => {
    const plan = { features: { timeTracking: true } }
    expect(
      canUse("invoiceTime", {
        permissions: ["invoice.create", "time.read"],
        plan,
      })
    ).toBe(true)
    expect(
      canUse("invoiceTime", { permissions: ["invoice.create"], plan })
    ).toBe(false)
    expect(
      canUse("invoiceTime", {
        permissions: ["invoice.create", "time.read"],
        plan: { features: { timeTracking: false } },
      })
    ).toBe(false)
  })

  it("offers a new quote to those who can create one", () => {
    expect(
      keys(quickActionsFor(me(["quote.read", "quote.create"]), null))
    ).toEqual(["quotes", "newQuote"])
  })

  it("needs the plan for time actions", () => {
    expect(canUse("timer", me(["time.track"], false))).toBe(false)
  })
})
