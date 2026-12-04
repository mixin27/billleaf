import {
  type DiscountFormValues,
  emptyLine,
  type LineFormValues,
} from "@workspace/contracts"
import { create } from "zustand"

export type DocumentKind = "invoice" | "quote"

/**
 * The invoice or quote being written on the phone. The client and line
 * sheets are their own screens, so the draft lives here rather than in the
 * form's state. One at a time; the editor starts it and clears it.
 */
export type DocumentDraft = {
  kind: DocumentKind
  /** The saved document being edited, or null for a new one. */
  id: string | null
  clientId: string | null
  clientName: string | null
  /** The document's currency (from the client, else the workspace). */
  currency: string
  title: string
  /** "YYYY-MM-DD" or "" (the server picks today). */
  issueDate: string
  /** Due date (invoice) or valid until (quote); "" for the default. */
  endDate: string
  notes: string
  terms: string
  lines: LineFormValues[]
  discount: DiscountFormValues
  /** Quotes: deposit due on acceptance (same shape as the discount). */
  deposit: DiscountFormValues
  /** The workspace's default tax rate (bps) for new lines. */
  taxBps: number
  dirty: boolean
}

type DraftStore = {
  draft: DocumentDraft | null
  start: (draft: Omit<DocumentDraft, "dirty">) => void
  patch: (patch: Partial<Omit<DocumentDraft, "dirty" | "kind" | "id">>) => void
  /** Replaces line `index`; `null` removes it. */
  setLine: (index: number, line: LineFormValues | null) => void
  addLine: (line: LineFormValues) => number
  reset: () => void
}

export const useDocumentDraft = create<DraftStore>((set, get) => ({
  draft: null,
  start: (draft) => set({ draft: { ...draft, dirty: false } }),
  patch: (patch) => {
    const d = get().draft
    if (d) set({ draft: { ...d, ...patch, dirty: true } })
  },
  setLine: (index, line) => {
    const d = get().draft
    if (!d) return
    const lines =
      line === null
        ? d.lines.filter((_, i) => i !== index)
        : d.lines.map((l, i) => (i === index ? line : l))
    set({ draft: { ...d, lines, dirty: true } })
  },
  addLine: (line) => {
    const d = get().draft
    if (!d) return -1
    set({ draft: { ...d, lines: [...d.lines, line], dirty: true } })
    return d.lines.length
  },
  reset: () => set({ draft: null }),
}))

/** A new line with the draft's default tax. */
export const newLine = (d: Pick<DocumentDraft, "taxBps">) => emptyLine(d.taxBps)
