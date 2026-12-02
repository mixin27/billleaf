import type { ContractDraft } from "@/stores/contract-draft"

/** Put `token` in `text` over the selection, and where the cursor goes. */
export function insertAt(
  text: string,
  selection: { start: number; end: number },
  token: string
) {
  const start = Math.max(0, Math.min(selection.start, text.length))
  const end = Math.max(start, Math.min(selection.end, text.length))
  return {
    text: text.slice(0, start) + token + text.slice(end),
    cursor: start + token.length,
  }
}

export type ContractBody = {
  title: string
  body: string
  quoteId: string | null
  projectId: string | null
  effectiveDate: string | null
  endDate: string | null
}

/** The draft as the API's create/update body, or what stops it. */
export function contractPayload(
  d: ContractDraft
):
  | { ok: true; clientId: string; body: ContractBody }
  | { ok: false; problem: string } {
  if (!d.clientId) return { ok: false, problem: "Pick a client" }
  const title = d.title.trim()
  if (!title) return { ok: false, problem: "Give the contract a title" }
  const body = d.body.trim()
  if (!body) return { ok: false, problem: "Write the contract text" }
  if (d.effectiveDate && d.endDate && d.endDate < d.effectiveDate)
    return { ok: false, problem: "The end date is before the start date" }
  return {
    ok: true,
    clientId: d.clientId,
    body: {
      title,
      body,
      quoteId: d.quoteId,
      projectId: d.projectId,
      effectiveDate: d.effectiveDate || null,
      endDate: d.endDate || null,
    },
  }
}
