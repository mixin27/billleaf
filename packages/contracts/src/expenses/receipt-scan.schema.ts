import { z } from "zod"

import { expensePaymentMethodSchema } from "./expenses.schema.js"

/**
 * Receipt scanning (ADR-0028): a photo or PDF of a receipt in, suggested
 * fields out. The file is saved right away and returned as `fileId`, to be
 * attached when the expense or cashbook entry is saved. The person always
 * reviews the fields before saving.
 *
 * - Expenses: `POST /v1/expenses/receipt-scan`
 * - Cashbook: `POST /v1/cashbooks/{bookId}/receipt-scan`
 * - Status: `GET /v1/receipt-scan`
 *
 * multipart/form-data `file`: JPEG, PNG or PDF, up to 5 MB.
 */
export const RECEIPT_SCAN_MAX_BYTES = 5 * 1024 * 1024

/** What was read. Every field may be missing. Amounts are minor units of `currency`. */
export const receiptScanFieldsSchema = z.object({
  vendor: z.string().nullable(),
  /** The receipt's date (YYYY-MM-DD). */
  date: z.iso.date().nullable(),
  /** The total paid, tax included. */
  amount: z.number().int().nullable(),
  taxAmount: z.number().int().nullable(),
  /** ISO 4217, e.g. "MMK". */
  currency: z.string().nullable(),
  paymentMethod: expensePaymentMethodSchema.nullable(),
  /** Receipt or invoice number. */
  reference: z.string().nullable(),
  /** A short line about what was bought. */
  description: z.string().nullable(),
  /** One of your categories (expense categories, or the book's). */
  categoryId: z.string().nullable(),
  categoryName: z.string().nullable(),
  /** Cashbook only: one of the book's payment modes. */
  modeId: z.string().nullable(),
  modeName: z.string().nullable(),
})
export type ReceiptScanFields = z.infer<typeof receiptScanFieldsSchema>

export const receiptScanWarningSchema = z.object({
  code: z.enum([
    /** The receipt is in another currency than the book or the default. */
    "currency_mismatch",
    /** It doesn't look like a receipt. */
    "not_a_receipt",
    /** Parts couldn't be read (blurry, cut off). */
    "unclear",
  ]),
  message: z.string(),
})
export type ReceiptScanWarning = z.infer<typeof receiptScanWarningSchema>

export const receiptScanSchema = z.object({
  /** The saved photo or PDF; send it back when saving to attach it. */
  fileId: z.string(),
  filename: z.string(),
  fields: receiptScanFieldsSchema,
  warnings: z.array(receiptScanWarningSchema),
  /** Scans left this month on your plan (null: no limit). */
  scansLeft: z.number().int().nullable(),
})
export type ReceiptScan = z.infer<typeof receiptScanSchema>

/** `GET /v1/receipt-scan`: whether to offer "Scan receipt", and how many are left. */
export const receiptScanStatusSchema = z.object({
  /** Off when the server has no scanner configured. */
  enabled: z.boolean(),
  /** This month's limit on your plan (null: no limit). */
  limit: z.number().int().nullable(),
  used: z.number().int(),
  scansLeft: z.number().int().nullable(),
})
export type ReceiptScanStatus = z.infer<typeof receiptScanStatusSchema>
