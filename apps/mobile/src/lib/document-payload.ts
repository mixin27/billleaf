import {
  type Discount,
  documentTotals,
  type LineItemInput,
  parseDiscount,
  toApiLines,
} from "@workspace/contracts"

import type { DocumentDraft } from "@/stores/document-draft"

import { normalizeAmount } from "./amount"

/** The create/update body for an invoice or a quote. */
export type DocumentBody = {
  clientId: string
  currency: string
  title: string | null
  issueDate?: string
  dueDate?: string
  validUntil?: string
  notes: string | null
  terms: string | null
  lines: LineItemInput[]
  discount: Discount | null
  /** Quotes only. */
  deposit?: Discount | null
}

/** What the editor sends, or what stops it (shown on the form). */
export type DocumentPayload =
  | {
      ok: true
      body: DocumentBody
      totals: ReturnType<typeof documentTotals>
    }
  | { ok: false; problem: string }

/**
 * The draft as the API's create/update body: typed numbers read with the
 * phone's decimal pad in mind, empty dates left to the server's defaults.
 */
export function documentPayload(d: DocumentDraft): DocumentPayload {
  if (!d.clientId) return { ok: false, problem: "Pick a client" }
  if (!d.lines.length) return { ok: false, problem: "Add a line" }
  const lines = toApiLines(d.lines, d.currency, normalizeAmount)
  if (!lines)
    return {
      ok: false,
      problem: "Each line needs a description, a quantity and a price",
    }
  const discount = parseDiscount(d.discount, d.currency, normalizeAmount)
  if (discount === undefined)
    return { ok: false, problem: "Check the discount" }
  const deposit =
    d.kind === "quote"
      ? parseDiscount(d.deposit, d.currency, normalizeAmount)
      : null
  if (deposit === undefined) return { ok: false, problem: "Check the deposit" }
  const end = d.endDate
    ? d.kind === "invoice"
      ? { dueDate: d.endDate }
      : { validUntil: d.endDate }
    : {}
  return {
    ok: true,
    body: {
      clientId: d.clientId,
      currency: d.currency,
      title: d.title.trim() || null,
      ...(d.issueDate ? { issueDate: d.issueDate } : {}),
      ...end,
      notes: d.notes.trim() || null,
      terms: d.terms.trim() || null,
      lines,
      discount,
      ...(d.kind === "quote" ? { deposit } : {}),
    },
    totals: documentTotals(lines, discount),
  }
}

/** Live totals while typing (invalid lines count as nothing). */
export function draftTotals(d: DocumentDraft) {
  const lines = d.lines.flatMap((l) => {
    const one = toApiLines([l], d.currency, normalizeAmount)
    return one ?? []
  })
  const discount =
    parseDiscount(d.discount, d.currency, normalizeAmount) ?? null
  return documentTotals(lines, discount)
}
