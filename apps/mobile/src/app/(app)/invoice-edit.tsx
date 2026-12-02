import { useLocalSearchParams } from "expo-router"

import { DocumentEditor } from "@/components/documents/document-editor"
import {
  useCreateInvoice,
  useInvoice,
  useIssueInvoice,
  useUpdateInvoice,
} from "@/features/invoices"
import { useCan } from "@/features/me"

/**
 * Write an invoice: `?id=` edits a draft, `?clientId=` starts one for a
 * client, and with neither you pick the client first.
 */
export default function InvoiceEditScreen() {
  const { id, clientId } = useLocalSearchParams<{
    id?: string
    clientId?: string
  }>()
  const can = useCan()
  const invoice = useInvoice(id ?? "")
  const create = useCreateInvoice()
  const update = useUpdateInvoice(id ?? "")
  const issue = useIssueInvoice()
  const inv = invoice.data
  return (
    <DocumentEditor
      kind="invoice"
      id={id}
      clientId={clientId}
      existing={{
        data: inv ? { ...inv, endDate: inv.dueDate } : undefined,
        error: invoice.error,
        isPlaceholderData: invoice.isPlaceholderData,
        refetch: invoice.refetch,
      }}
      save={(draftId, body) =>
        draftId ? update.mutateAsync(body) : create.mutateAsync(body)
      }
      saving={create.isPending || update.isPending}
      finish={
        can("invoice.send")
          ? {
              label: "Save and issue",
              confirmTitle: "Issue this invoice?",
              confirmMessage:
                "It gets its number and can't be edited after this.",
              confirmLabel: "Issue",
              done: "Invoice issued",
              run: (savedId) => issue.mutateAsync(savedId),
              running: issue.isPending,
            }
          : null
      }
      detail="/invoice/[id]"
    />
  )
}
