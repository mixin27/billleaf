import { useLocalSearchParams } from "expo-router"

import { DocumentEditor } from "@/components/documents/document-editor"
import { useCan } from "@/features/me"
import {
  useCreateQuote,
  useMarkQuoteSent,
  useQuote,
  useUpdateQuote,
} from "@/features/quotes"

/**
 * Write a quote: `?id=` edits a draft, `?clientId=` starts one for a
 * client, and with neither you pick the client first.
 */
export default function QuoteEditScreen() {
  const { id, clientId } = useLocalSearchParams<{
    id?: string
    clientId?: string
  }>()
  const can = useCan()
  const quote = useQuote(id ?? "")
  const create = useCreateQuote()
  const update = useUpdateQuote(id ?? "")
  const send = useMarkQuoteSent()
  const q = quote.data
  return (
    <DocumentEditor
      kind="quote"
      id={id}
      clientId={clientId}
      existing={{
        data: q ? { ...q, endDate: q.validUntil } : undefined,
        error: quote.error,
        isPlaceholderData: quote.isPlaceholderData,
        refetch: quote.refetch,
      }}
      save={(draftId, body) =>
        draftId ? update.mutateAsync(body) : create.mutateAsync(body)
      }
      saving={create.isPending || update.isPending}
      finish={
        can("quote.send")
          ? {
              label: "Save and mark sent",
              confirmTitle: "Mark this quote as sent?",
              confirmMessage:
                "It gets its number and can't be edited after this. Email it from the quote.",
              confirmLabel: "Mark sent",
              done: "Quote marked as sent",
              run: (savedId) => send.mutateAsync(savedId),
              running: send.isPending,
            }
          : null
      }
      detail="/quote/[id]"
    />
  )
}
