import { describe, expect, it } from "vitest"

import {
  emptyLine,
  parseDiscount,
  toApiLines,
  toDiscountFormValues,
  toLineFormValues,
} from "./line-form.js"

/** The phone's decimal pad: "18,40" means 18.40. */
const commaDecimal = (s: string) => s.replace(",", ".")

describe("line form", () => {
  it("starts a line at one, with the workspace's tax", () => {
    expect(emptyLine(700)).toEqual({
      description: "",
      quantity: "1",
      unitPrice: "",
      taxRate: "7",
    })
  })

  it("turns typed lines into API lines, or null if any is invalid", () => {
    expect(
      toApiLines(
        [
          {
            description: " Design ",
            quantity: "2",
            unitPrice: "150.50",
            taxRate: "7",
          },
        ],
        "USD"
      )
    ).toEqual([
      { description: "Design", quantity: 2, unitPrice: 15050, taxRateBps: 700 },
    ])
    expect(
      toApiLines(
        [{ description: "", quantity: "1", unitPrice: "10", taxRate: "" }],
        "USD"
      )
    ).toBeNull()
    expect(
      toApiLines(
        [{ description: "x", quantity: "0", unitPrice: "10", taxRate: "" }],
        "USD"
      )
    ).toBeNull()
  })

  it("reads decimal commas when given the phone's normalizer", () => {
    const line = {
      description: "Hours",
      quantity: "1,5",
      unitPrice: "18,40",
      taxRate: "",
    }
    expect(toApiLines([line], "USD", commaDecimal)).toEqual([
      { description: "Hours", quantity: 1.5, unitPrice: 1840, taxRateBps: 0 },
    ])
  })

  it("round-trips saved lines and discounts", () => {
    const saved = [
      { description: "Logo", quantity: 1, unitPrice: 30000, taxRateBps: 500 },
    ]
    expect(toApiLines(toLineFormValues(saved, "USD"), "USD")).toEqual(saved)
    expect(
      parseDiscount(
        toDiscountFormValues({ type: "percent", value: 1000 }, "USD"),
        "USD"
      )
    ).toEqual({ type: "percent", value: 1000 })
    expect(
      parseDiscount(
        toDiscountFormValues({ type: "amount", value: 2500 }, "USD"),
        "USD"
      )
    ).toEqual({ type: "amount", value: 2500 })
  })

  it("treats an empty discount as none and a bad one as invalid", () => {
    expect(
      parseDiscount({ discountType: "percent", discountValue: "" }, "USD")
    ).toBeNull()
    expect(
      parseDiscount({ discountType: "percent", discountValue: "150" }, "USD")
    ).toBeUndefined()
    expect(
      parseDiscount(
        { discountType: "amount", discountValue: "5,50" },
        "USD",
        commaDecimal
      )
    ).toEqual({ type: "amount", value: 550 })
  })
})
