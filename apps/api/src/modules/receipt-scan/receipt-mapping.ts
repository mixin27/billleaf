import {
  currencyDigits,
  expensePaymentMethodSchema,
  type ReceiptScanFields,
  type ReceiptScanWarning,
} from "@workspace/contracts"

import type { RawReceipt } from "./receipt-scanner.js"

type Option = { id: string; name: string; archived?: boolean }

/**
 * "12,500.50" / "12500.5" → minor units of `currency` (rounded half away
 * from zero past the currency's digits). Null if it isn't a positive number.
 * String arithmetic only: no float touches money.
 */
export function decimalToMinor(
  value: string | null,
  currency: string
): number | null {
  if (!value) return null
  const s = value.replace(/[\s,_]/g, "")
  const m = /^(\d+)(?:\.(\d*))?$/.exec(s)
  if (!m) return null
  const digits = currencyDigits(currency)
  const whole = m[1]!
  const frac = m[2] ?? ""
  const kept = frac.slice(0, digits).padEnd(digits, "0")
  let minor = Number(whole) * 10 ** digits + Number(kept || 0)
  if (frac.length > digits && Number(frac[digits]) >= 5) minor += 1
  if (!Number.isSafeInteger(minor) || minor <= 0) return null
  return minor
}

const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase()

/** The active option whose name matches (case and spacing ignored). */
export function matchOption(
  name: string | null,
  options: Option[]
): Option | null {
  if (!name) return null
  const want = norm(name)
  return options.find((o) => !o.archived && norm(o.name) === want) ?? null
}

function validDate(s: string | null): string | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
    ? s
    : null
}

const clip = (s: string | null, max: number) => {
  const t = s?.trim()
  return t ? t.slice(0, max) : null
}

/**
 * The model's answer → form fields and warnings. Everything is validated
 * here; anything doubtful becomes null so the person fills it in.
 */
export function mapReceipt(
  raw: RawReceipt,
  opts: {
    categories: Option[]
    modes?: Option[]
    /** The book's currency, or the workspace default. */
    expectedCurrency: string
  }
): { fields: ReceiptScanFields; warnings: ReceiptScanWarning[] } {
  const warnings: ReceiptScanWarning[] = []
  const code = raw.currency?.trim().toUpperCase() ?? null
  const currency = code && /^[A-Z]{3}$/.test(code) ? code : null
  const amountCurrency = currency ?? opts.expectedCurrency
  const category = matchOption(raw.category, opts.categories)
  const mode = matchOption(raw.payment_mode, opts.modes ?? [])
  const method = expensePaymentMethodSchema.safeParse(raw.payment_method)

  const fields: ReceiptScanFields = {
    vendor: clip(raw.vendor, 200),
    date: validDate(raw.date),
    amount: decimalToMinor(raw.total, amountCurrency),
    taxAmount: decimalToMinor(raw.tax, amountCurrency),
    currency,
    paymentMethod: method.success ? method.data : null,
    reference: clip(raw.reference, 100),
    description: clip(raw.description, 500),
    categoryId: category?.id ?? null,
    categoryName: category?.name ?? null,
    modeId: mode?.id ?? null,
    modeName: mode?.name ?? null,
  }
  if (
    fields.taxAmount !== null &&
    fields.amount !== null &&
    fields.taxAmount > fields.amount
  )
    fields.taxAmount = null

  if (!raw.is_receipt)
    warnings.push({
      code: "not_a_receipt",
      message:
        "This doesn't look like a receipt. Check the details before saving.",
    })
  else if (raw.legibility !== "clear" || fields.amount === null)
    warnings.push({
      code: "unclear",
      message:
        "Parts of the receipt couldn't be read. Fill in anything missing.",
    })
  if (currency && currency !== opts.expectedCurrency)
    warnings.push({
      code: "currency_mismatch",
      message: `The receipt is in ${currency}, not ${opts.expectedCurrency}. Check the amount.`,
    })
  return { fields, warnings }
}
