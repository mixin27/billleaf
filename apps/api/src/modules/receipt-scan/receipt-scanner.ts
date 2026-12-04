import { z } from "zod"

/**
 * What the model returns (ADR-0028). Plain strings, no min/max constraints
 * (structured outputs don't support them); `mapReceipt` validates and
 * converts. Amounts stay decimal strings so no float touches money.
 */
export const rawReceiptSchema = z.object({
  is_receipt: z
    .boolean()
    .describe(
      "True if the image is a receipt, bill or invoice for a purchase."
    ),
  legibility: z
    .enum(["clear", "partly", "unreadable"])
    .describe("How well the important parts (total, date) could be read."),
  vendor: z
    .string()
    .nullable()
    .describe("The shop or company that was paid, as printed."),
  date: z
    .string()
    .nullable()
    .describe("Purchase date as YYYY-MM-DD, or null if not printed."),
  total: z
    .string()
    .nullable()
    .describe(
      "The final amount paid, tax included, as a plain decimal number without thousands separators or symbols, e.g. 12500 or 12.50."
    ),
  tax: z
    .string()
    .nullable()
    .describe("Tax included in the total, same format as total, or null."),
  currency: z
    .string()
    .nullable()
    .describe(
      "ISO 4217 code of the amounts (e.g. MMK, USD, THB), or null if not shown."
    ),
  payment_method: z
    .enum(["bank_transfer", "card", "cash", "mobile_wallet", "other"])
    .nullable()
    .describe("How it was paid, if the receipt says."),
  reference: z
    .string()
    .nullable()
    .describe("Receipt, invoice or transaction number, if printed."),
  description: z
    .string()
    .nullable()
    .describe(
      "A short summary of what was bought, at most 80 characters, in the receipt's language."
    ),
  category: z
    .string()
    .nullable()
    .describe(
      "Exactly one name from the category list given, or null if none fits."
    ),
  payment_mode: z
    .string()
    .nullable()
    .describe(
      "Exactly one name from the payment mode list given, or null if none fits or no list was given."
    ),
})
export type RawReceipt = z.infer<typeof rawReceiptSchema>

export type ReceiptScanInput = {
  body: Buffer
  contentType: string
  /** The names the model may pick a category from. */
  categories: string[]
  /** Cashbook payment modes; empty for expenses. */
  modes: string[]
  /** The currency expected (the book's, or the workspace default). */
  currency: string
}

export type ReceiptScanOutput = {
  receipt: RawReceipt
  model: string
  inputTokens: number | null
  outputTokens: number | null
}

/** Reads a receipt image or PDF. Implementations: off, fake, anthropic. */
export interface ReceiptScanner {
  readonly enabled: boolean
  scan(input: ReceiptScanInput): Promise<ReceiptScanOutput>
}

export const RECEIPT_SCANNER = Symbol("RECEIPT_SCANNER")

/** RECEIPT_SCANNER=off: the feature is hidden. */
export class OffReceiptScanner implements ReceiptScanner {
  readonly enabled = false
  scan(): Promise<ReceiptScanOutput> {
    throw new Error("Receipt scanning is off")
  }
}

/** RECEIPT_SCANNER=fake: fixed answers, no network (tests, CI, local dev). */
export class FakeReceiptScanner implements ReceiptScanner {
  readonly enabled = true
  /** Tests may swap the next answer (or make it throw). */
  next: ((input: ReceiptScanInput) => RawReceipt) | null = null

  async scan(input: ReceiptScanInput): Promise<ReceiptScanOutput> {
    const receipt = this.next?.(input) ?? {
      is_receipt: true,
      legibility: "clear" as const,
      vendor: "City Mart",
      date: "2026-12-01",
      total: "12500",
      tax: "500",
      currency: input.currency,
      payment_method: "cash" as const,
      reference: "R-1001",
      description: "Office supplies",
      category: input.categories[0] ?? null,
      payment_mode: input.modes[0] ?? null,
    }
    this.next = null
    return { receipt, model: "fake", inputTokens: 0, outputTokens: 0 }
  }
}
