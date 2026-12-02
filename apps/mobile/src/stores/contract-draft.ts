import { create } from "zustand"

/**
 * The contract being written on the phone. The client picker is its own
 * screen, so the draft lives here; the editor starts it and clears it.
 */
export type ContractDraft = {
  /** The saved contract being edited, or null for a new one. */
  id: string | null
  clientId: string | null
  clientName: string | null
  title: string
  /** "YYYY-MM-DD" or "". */
  effectiveDate: string
  endDate: string
  quoteId: string | null
  projectId: string | null
  /** Plain text with the Markdown subset and {{merge.fields}}. */
  body: string
  dirty: boolean
}

type Store = {
  draft: ContractDraft | null
  start: (draft: Omit<ContractDraft, "dirty">) => void
  patch: (patch: Partial<Omit<ContractDraft, "dirty" | "id">>) => void
  reset: () => void
}

export const useContractDraft = create<Store>((set, get) => ({
  draft: null,
  start: (draft) => set({ draft: { ...draft, dirty: false } }),
  patch: (patch) => {
    const d = get().draft
    if (d) set({ draft: { ...d, ...patch, dirty: true } })
  },
  reset: () => set({ draft: null }),
}))
