import { describe, expect, it } from "vitest"

import { invoiceDue, invoiceSettled, invoiceState } from "./invoices.schema.js"

const base = {
  status: "issued" as const,
  total: 10_000,
  amountPaid: 0,
  dueDate: "2026-11-30",
}

describe("invoiceState", () => {
  it("derives open / overdue / partially paid / paid", () => {
    expect(invoiceState(base, "2026-11-15").displayStatus).toBe("open")
    expect(invoiceState(base, "2026-12-01")).toMatchObject({
      displayStatus: "overdue",
      isOverdue: true,
    })
    expect(
      invoiceState({ ...base, amountPaid: 4_000 }, "2026-11-15")
    ).toMatchObject({
      displayStatus: "partially_paid",
      amountDue: 6_000,
    })
    // Partially paid but late still shows overdue.
    expect(
      invoiceState({ ...base, amountPaid: 4_000 }, "2026-12-01").displayStatus
    ).toBe("overdue")
    expect(
      invoiceState({ ...base, amountPaid: 10_000 }, "2026-12-01")
    ).toMatchObject({
      displayStatus: "paid",
      isOverdue: false,
      amountDue: 0,
    })
  })

  it("keeps drafts and void invoices out of overdue", () => {
    expect(
      invoiceState({ ...base, status: "draft" }, "2027-01-01").displayStatus
    ).toBe("draft")
    expect(
      invoiceState({ ...base, status: "void" }, "2027-01-01")
    ).toMatchObject({
      displayStatus: "void",
      isOverdue: false,
    })
  })
})

describe("invoiceDue / invoiceSettled (ADR-0029)", () => {
  it("counts payments, credit notes and applied client credit once each", () => {
    const inv = {
      total: 10_000,
      amountPaid: 2_000,
      amountCredited: 1_000,
      amountApplied: 3_000,
    }
    expect(invoiceSettled(inv)).toBe(6_000)
    expect(invoiceDue(inv)).toBe(4_000)
    expect(invoiceDue({ total: 10_000, amountPaid: 0 })).toBe(10_000)
  })

  it("an invoice paid by credit alone shows paid", () => {
    expect(
      invoiceState({ ...base, amountApplied: 10_000 }, "2026-12-01")
        .displayStatus
    ).toBe("paid")
    expect(
      invoiceState({ ...base, amountApplied: 4_000 }, "2026-11-15")
    ).toMatchObject({ displayStatus: "partially_paid", amountDue: 6_000 })
  })
})
