import { z } from "zod"

import { optionalText } from "../common/locale.js"
import { currencyCodeSchema } from "../common/money.js"

/**
 * Client credit and retainers (ADR-0029). Money a client prepaid, kept as
 * a ledger per client and currency:
 *
 * - **received**: a payment on a retainer or deposit invoice
 * - **applied**: used on an invoice (lowers its amount due; not a payment)
 * - **released**: taken back off an invoice
 * - **reversed**: the payment that funded it was refunded or voided
 * - **adjustment**: set by hand, with a note
 *
 * Routes: `GET /v1/clients/{id}/credit`,
 * `POST /v1/clients/{id}/credit/adjustments`,
 * `POST /v1/clients/{id}/retainer-invoices`,
 * `POST /v1/invoices/{id}/apply-credit`, `DELETE /v1/invoices/{id}/credit`.
 */
export const clientCreditKindSchema = z.enum([
  "received",
  "applied",
  "released",
  "reversed",
  "adjustment",
])
export type ClientCreditKind = z.infer<typeof clientCreditKindSchema>

export const CLIENT_CREDIT_KIND_LABELS: Record<ClientCreditKind, string> = {
  received: "Paid in",
  applied: "Used on invoice",
  released: "Returned from invoice",
  reversed: "Payment refunded",
  adjustment: "Adjustment",
}

export const clientCreditBalanceSchema = z.object({
  currency: z.string(),
  /** Minor units; can be negative only after an adjustment. */
  amount: z.number().int(),
})
export type ClientCreditBalance = z.infer<typeof clientCreditBalanceSchema>

export const clientCreditEntrySchema = z.object({
  id: z.string(),
  kind: clientCreditKindSchema,
  /** Signed: + adds to the balance, − takes from it. */
  amount: z.number().int(),
  currency: z.string(),
  invoiceId: z.string().nullable(),
  invoiceNumber: z.string().nullable(),
  paymentId: z.string().nullable(),
  note: z.string().nullable(),
  createdAt: z.iso.datetime(),
})
export type ClientCreditEntry = z.infer<typeof clientCreditEntrySchema>

export const clientCreditSchema = z.object({
  clientId: z.string(),
  /** Currencies with a balance or history, largest balance first. */
  balances: z.array(clientCreditBalanceSchema),
  /** Newest first (the latest 100). */
  entries: z.array(clientCreditEntrySchema),
  autoApplyCredit: z.boolean(),
})
export type ClientCredit = z.infer<typeof clientCreditSchema>

/** Use some of the client's credit on an issued invoice. */
export const applyCreditSchema = z.object({
  /** Minor units of the invoice's currency; at most the credit and the amount due. */
  amount: z.number().int().positive(),
})
export type ApplyCreditInput = z.infer<typeof applyCreditSchema>

/** Change a balance by hand: an opening balance, or credit paid back. */
export const creditAdjustmentSchema = z.object({
  currency: currencyCodeSchema,
  /** Signed minor units, not 0. */
  amount: z
    .number()
    .int()
    .refine((n) => n !== 0, "Enter an amount other than 0"),
  note: z.string().trim().min(1, "Say why").max(500),
})
export type CreditAdjustmentInput = z.infer<typeof creditAdjustmentSchema>

/** A draft retainer invoice: "Request top-up". */
export const createRetainerInvoiceSchema = z.object({
  amount: z.number().int().positive(),
  /** Defaults to the client's currency, then the workspace's. */
  currency: currencyCodeSchema.optional(),
  title: optionalText(200),
  /** The line's text; defaults to "Retainer top-up". */
  description: optionalText(500),
})
export type CreateRetainerInvoiceInput = z.input<
  typeof createRetainerInvoiceSchema
>
