import { fromMinorUnits, toMinorUnits } from "../common/money.js"
import type { Discount, LineItem } from "./line-items.js"

/**
 * Document lines and discount as typed in forms (strings, so partial input
 * is allowed), and their conversion to and from the API's shapes. Shared
 * by the web editors and the mobile app.
 */

/** Line item as edited in forms (strings, so partial input is allowed). */
export type LineFormValues = {
  description: string
  quantity: string
  unitPrice: string
  taxRate: string
}

export const emptyLine = (taxBps = 0): LineFormValues => ({
  description: "",
  quantity: "1",
  unitPrice: "",
  taxRate: taxBps ? String(taxBps / 100) : "",
})

export function toLineFormValues(
  lines: Pick<
    LineItem,
    "description" | "quantity" | "unitPrice" | "taxRateBps"
  >[],
  currency: string
): LineFormValues[] {
  return lines.map((l) => ({
    description: l.description,
    quantity: String(l.quantity),
    unitPrice: fromMinorUnits(l.unitPrice, currency),
    taxRate: l.taxRateBps ? String(l.taxRateBps / 100) : "",
  }))
}

/**
 * How typed numbers are read before parsing. The web reads them as they
 * are; the phone passes its decimal-pad normalizer ("18,40" → "18.40").
 */
export type NormalizeNumber = (typed: string) => string
const asTyped: NormalizeNumber = (s) => s

/** Parse a line's strings; null fields mean "invalid" (shown inline). */
export function parseLine(
  l: LineFormValues,
  currency: string,
  normalize: NormalizeNumber = asTyped
) {
  const quantity = Number.parseFloat(normalize(l.quantity))
  const unitPrice = toMinorUnits(normalize(l.unitPrice) || "0", currency)
  const taxRateBps = Math.round(
    Number.parseFloat(normalize(l.taxRate) || "0") * 100
  )
  return {
    description: l.description.trim(),
    quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : null,
    unitPrice: unitPrice !== null && unitPrice >= 0 ? unitPrice : null,
    taxRateBps:
      Number.isFinite(taxRateBps) && taxRateBps >= 0 && taxRateBps <= 10_000
        ? taxRateBps
        : null,
  }
}

/** Parsed lines ready for the API, or null if any line is invalid. */
export function toApiLines(
  lines: LineFormValues[],
  currency: string,
  normalize: NormalizeNumber = asTyped
) {
  const parsed = lines.map((l) => parseLine(l, currency, normalize))
  if (
    parsed.some(
      (l) =>
        !l.description ||
        l.quantity === null ||
        l.unitPrice === null ||
        l.taxRateBps === null
    )
  ) {
    return null
  }
  return parsed.map((l) => ({
    description: l.description,
    quantity: l.quantity!,
    unitPrice: l.unitPrice!,
    taxRateBps: l.taxRateBps!,
  }))
}

/** The document discount as edited in forms. */
export type DiscountFormValues = {
  discountType: "none" | "percent" | "amount"
  discountValue: string
}

export function toDiscountFormValues(
  d: Discount | null | undefined,
  currency: string
): DiscountFormValues {
  if (!d) return { discountType: "none", discountValue: "" }
  return d.type === "percent"
    ? { discountType: "percent", discountValue: String(d.value / 100) }
    : {
        discountType: "amount",
        discountValue: fromMinorUnits(d.value, currency),
      }
}

/**
 * The form's discount for the API: null for none (or an empty value),
 * undefined when the value can't be read (shown as invalid).
 */
export function parseDiscount(
  v: Partial<DiscountFormValues>,
  currency: string,
  normalize: NormalizeNumber = asTyped
): Discount | null | undefined {
  const raw = normalize((v.discountValue ?? "").trim())
  if (!v.discountType || v.discountType === "none" || !raw) return null
  if (v.discountType === "percent") {
    const bps = Math.round(Number.parseFloat(raw) * 100)
    return Number.isFinite(bps) && bps >= 1 && bps <= 10_000
      ? { type: "percent", value: bps }
      : undefined
  }
  const minor = toMinorUnits(raw, currency)
  return minor !== null && minor >= 1
    ? { type: "amount", value: minor }
    : undefined
}
