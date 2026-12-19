"use client"

import { INVOICE_KIND_LABELS, type Invoice } from "@workspace/contracts"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog"
import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { Textarea } from "@workspace/ui/components/textarea"
import Link from "next/link"
import { useRouter } from "next/navigation"
import * as React from "react"
import { toast } from "sonner"

import { DocumentSheet, toParty } from "@/components/documents/document-sheet"
import { SendDialog } from "@/components/documents/send-dialog"
import { usePermissions } from "@/components/permissions/can"
import {
  ApplyCreditDialog,
  useClientCredit,
  useReleaseCredit,
} from "@/features/client-credit"
import { useClient } from "@/features/clients"
import { CreditNoteDialog, InvoiceCreditNotes } from "@/features/credit-notes"
import { useHasPaymentMethodFor } from "@/features/payment-accounts"
import {
  InvoicePayments,
  PaymentProofsPanel,
  RecordPaymentDialog,
} from "@/features/payments"
import { useWorkspaceProfile, useWorkspaceStore } from "@/features/workspace"
import { errorMessage } from "@/lib/api"
import { openPdf } from "@/lib/download"
import { formatDate } from "@/lib/format"

import {
  type InvoiceAction,
  useDeleteInvoice,
  useInvoiceAction,
  useSendInvoice,
  useVoidInvoice,
} from "../api/mutations"
import { useInvoice } from "../api/queries"
import { InvoiceReminders } from "./invoice-reminders"
import { InvoiceStatusBadge } from "./invoice-status-badge"
import { PageHeader } from "@/components/page-header"

export function InvoiceDetail({ invoiceId }: { invoiceId: string }) {
  const invoice = useInvoice(invoiceId)
  const slug = useWorkspaceStore((s) => s.workspace?.slug)
  if (invoice.isPending) return <Skeleton className="h-96 w-full" />
  if (invoice.error) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm text-destructive">{invoice.error.message}</p>
        <Link href={`/${slug}/invoices`} className="text-sm underline">
          Back to invoices
        </Link>
      </div>
    )
  }
  return <InvoiceDetailView invoice={invoice.data} />
}

function InvoiceDetailView({ invoice }: { invoice: Invoice }) {
  const router = useRouter()
  const slug = useWorkspaceStore((s) => s.workspace?.slug)
  const profile = useWorkspaceProfile()
  const client = useClient(invoice.clientId)
  const { can } = usePermissions()
  const action = useInvoiceAction(invoice.id)
  const send = useSendInvoice(invoice.id)
  const voidInvoice = useVoidInvoice(invoice.id)
  const remove = useDeleteInvoice(invoice.id)
  const [dialog, setDialog] = React.useState<
    | "issue"
    | "delete"
    | "void"
    | "send"
    | "pay"
    | "credit"
    | "use-credit"
    | "release-credit"
    | null
  >(null)
  const [voidReason, setVoidReason] = React.useState("")
  const locale = profile.data?.locale
  const clientCredit = useClientCredit(invoice.clientId)
  const release = useReleaseCredit(invoice.id)
  const creditAvailable =
    clientCredit.data?.balances.find((b) => b.currency === invoice.currency)
      ?.amount ?? 0
  const draft = invoice.status === "draft"
  const issued = invoice.status === "issued"
  // Clients only see payment methods that take the invoice's currency.
  const canPay = useHasPaymentMethodFor(invoice.currency)
  const noWayToPay =
    canPay === false && (draft || (issued && invoice.amountDue > 0))
  const noWayToPayNotice = noWayToPay ? (
    <NoPaymentMethodNotice
      currency={invoice.currency}
      settingsHref={
        can("workspace.update") ? `/${slug}/settings/payment-methods` : null
      }
    />
  ) : null
  const primaryEmail =
    client.data?.contacts.find((c) => c.isPrimary && c.email)?.email ??
    client.data?.email ??
    null

  const run = (a: InvoiceAction) =>
    action.mutate(a, {
      onSuccess: (result) => {
        toast.success(
          a === "issue"
            ? `Issued as ${result?.number}`
            : "Duplicated as a new draft"
        )
        if (a === "duplicate" && result)
          router.push(`/${slug}/invoices/${result.id}/edit`)
        if (a === "issue") setDialog("send")
      },
      onError: (e) => toast.error(errorMessage(e)),
    })

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={invoice.number ?? "Draft invoice"}
        badge={
          <span className="flex items-center gap-2">
            <InvoiceStatusBadge status={invoice.displayStatus} />
            {invoice.kind !== "standard" ? (
              <Badge variant="outline">
                {INVOICE_KIND_LABELS[invoice.kind]}
              </Badge>
            ) : null}
          </span>
        }
        meta={
          <>
            {invoice.title ? (
              <p className="text-sm text-muted-foreground">{invoice.title}</p>
            ) : null}
            <p className="mt-1 text-xs text-muted-foreground">
              {invoice.recurringId ? (
                <>
                  <Link
                    className="underline"
                    href={`/${slug}/invoices/recurring/${invoice.recurringId}`}
                  >
                    Recurring schedule
                  </Link>
                  {" · "}
                </>
              ) : null}
              {invoice.quoteId ? (
                <>
                  From quote{" "}
                  <Link
                    className="underline"
                    href={`/${slug}/quotes/${invoice.quoteId}`}
                  >
                    {invoice.quoteNumber}
                  </Link>
                  {" · "}
                </>
              ) : null}
              {invoice.lastSentAt
                ? `Last emailed to ${invoice.lastSentTo} on ${formatDate(invoice.lastSentAt, locale)}`
                : issued
                  ? "Not emailed yet"
                  : null}
              {invoice.status === "void" && invoice.voidReason
                ? `Voided: ${invoice.voidReason}`
                : null}
            </p>
          </>
        }
        actions={
          <>
            <div className="flex flex-wrap gap-2">
              {draft && can("invoice.update") ? (
                <Button
                  variant="outline"
                  nativeButton={false}
                  render={
                    <Link href={`/${slug}/invoices/${invoice.id}/edit`} />
                  }
                >
                  Edit
                </Button>
              ) : null}
              {draft && can("invoice.send") ? (
                <Button
                  onClick={() => setDialog("issue")}
                  disabled={action.isPending}
                >
                  Issue invoice
                </Button>
              ) : null}
              {issued && invoice.amountDue > 0 && can("payment.record") ? (
                <Button variant="outline" onClick={() => setDialog("pay")}>
                  Record payment
                </Button>
              ) : null}
              {issued &&
              invoice.kind === "standard" &&
              invoice.amountDue > 0 &&
              creditAvailable > 0 &&
              can("payment.record") ? (
                <Button
                  variant="outline"
                  onClick={() => setDialog("use-credit")}
                >
                  Use credit
                </Button>
              ) : null}
              {issued && can("invoice.send") ? (
                <Button onClick={() => setDialog("send")}>
                  {invoice.lastSentAt ? "Send again" : "Send"}
                </Button>
              ) : null}
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={<Button variant="outline">More</Button>}
                />
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onClick={() =>
                      openPdf(`/v1/invoices/${invoice.id}/pdf`).catch((e) =>
                        toast.error(errorMessage(e))
                      )
                    }
                  >
                    Download PDF
                  </DropdownMenuItem>
                  {can("invoice.create") ? (
                    <DropdownMenuItem onClick={() => run("duplicate")}>
                      Duplicate
                    </DropdownMenuItem>
                  ) : null}
                  {issued && can("invoice.void") ? (
                    <DropdownMenuItem onClick={() => setDialog("credit")}>
                      Issue credit note
                    </DropdownMenuItem>
                  ) : null}
                  {issued &&
                  invoice.amountApplied > 0 &&
                  can("payment.record") ? (
                    <DropdownMenuItem
                      onClick={() => setDialog("release-credit")}
                    >
                      Remove credit
                    </DropdownMenuItem>
                  ) : null}
                  {issued &&
                  invoice.amountPaid === 0 &&
                  invoice.amountApplied === 0 &&
                  !invoice.creditNotes.some((c) => c.status === "issued") &&
                  can("invoice.void") ? (
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => setDialog("void")}
                    >
                      Void invoice
                    </DropdownMenuItem>
                  ) : null}
                  {draft && can("invoice.update") ? (
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => setDialog("delete")}
                    >
                      Delete draft
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </>
        }
      />

      {noWayToPayNotice}

      {invoice.status === "issued" ? (
        <PaymentProofsPanel invoiceId={invoice.id} locale={locale} />
      ) : null}

      <DocumentSheet
        issuer={invoice.issuerSnapshot ?? toParty(profile.data)}
        recipient={invoice.clientSnapshot ?? toParty(client.data)}
        recipientLabel="Bill to"
        meta={[
          { label: "Invoice", value: invoice.number ?? "Draft" },
          { label: "Issued", value: formatDate(invoice.issueDate, locale) },
          {
            label: "Due",
            value: invoice.dueDate
              ? formatDate(invoice.dueDate, locale)
              : "On issue",
          },
          { label: "Currency", value: invoice.currency },
        ]}
        lines={invoice.lines}
        currency={invoice.currency}
        locale={locale}
        subtotal={invoice.subtotal}
        discount={invoice.discount}
        discountTotal={invoice.discountTotal}
        taxTotal={invoice.taxTotal}
        total={invoice.total}
        extraTotals={
          invoice.status === "issued"
            ? [
                ...(invoice.amountPaid > 0
                  ? [{ label: "Paid", amount: invoice.amountPaid }]
                  : []),
                ...(invoice.amountCredited > 0
                  ? [{ label: "Credited", amount: invoice.amountCredited }]
                  : []),
                ...(invoice.amountApplied > 0
                  ? [
                      {
                        label: invoice.depositInvoice
                          ? "Deposit applied"
                          : "Credit applied",
                        amount: invoice.amountApplied,
                      },
                    ]
                  : []),
                {
                  label: "Amount due",
                  amount: invoice.amountDue,
                  strong: true,
                },
              ]
            : []
        }
        notes={invoice.notes}
        terms={invoice.terms}
        footer={profile.data?.documentFooter}
        logoUrl={profile.data?.logoUrl}
      />

      <InvoiceReminders invoice={invoice} locale={locale} />

      {invoice.status !== "draft" ? (
        <InvoicePayments
          invoiceId={invoice.id}
          locale={locale}
          defaultEmail={primaryEmail}
        />
      ) : null}

      <InvoiceCreditNotes
        invoice={invoice}
        locale={locale}
        defaultEmail={primaryEmail}
      />

      {issued ? (
        <CreditNoteDialog
          invoice={invoice}
          open={dialog === "credit"}
          onOpenChange={(o) => setDialog(o ? "credit" : null)}
          locale={locale}
        />
      ) : null}

      {issued ? (
        <ApplyCreditDialog
          open={dialog === "use-credit"}
          onOpenChange={(o) => setDialog(o ? "use-credit" : null)}
          invoice={invoice}
          available={creditAvailable}
          locale={locale}
        />
      ) : null}

      <AlertDialog
        open={dialog === "release-credit"}
        onOpenChange={(o) => !o && setDialog(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Remove the credit from this invoice?
            </AlertDialogTitle>
            <AlertDialogDescription>
              The credit used on it goes back to the client&apos;s balance and
              the amount due goes up by the same amount.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                release.mutate(undefined, {
                  onSuccess: () =>
                    toast.success("Credit returned to the client"),
                  onError: (e) => toast.error(errorMessage(e)),
                })
                setDialog(null)
              }}
            >
              Remove credit
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <RecordPaymentDialog
        open={dialog === "pay"}
        onOpenChange={(o) => setDialog(o ? "pay" : null)}
        invoice={invoice}
        locale={locale}
      />

      <SendDialog
        open={dialog === "send"}
        onOpenChange={(o) => setDialog(o ? "send" : null)}
        title={`Email ${invoice.number ?? "invoice"}`}
        clientId={invoice.clientId}
        defaultTo={primaryEmail}
        pending={send.isPending}
        notice={noWayToPayNotice}
        onSend={(input) =>
          send.mutate(input, {
            onSuccess: (r) => {
              toast.success(`Invoice emailed to ${r.lastSentTo}`)
              setDialog(null)
            },
            onError: (e) => toast.error(errorMessage(e)),
          })
        }
      />

      <Dialog
        open={dialog === "void"}
        onOpenChange={(o) => setDialog(o ? "void" : null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Void {invoice.number}?</DialogTitle>
            <DialogDescription>
              The invoice stays in your records marked void and its number is
              not reused. Duplicate it to issue a corrected one.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            placeholder="Reason, e.g. issued to the wrong client"
            value={voidReason}
            onChange={(e) => setVoidReason(e.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={voidReason.trim().length < 3 || voidInvoice.isPending}
              onClick={() =>
                voidInvoice.mutate(voidReason.trim(), {
                  onSuccess: () => {
                    toast.success("Invoice voided")
                    setDialog(null)
                    setVoidReason("")
                  },
                  onError: (e) => toast.error(errorMessage(e)),
                })
              }
            >
              Void invoice
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={dialog === "issue" || dialog === "delete"}
        onOpenChange={(o) => !o && setDialog(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {dialog === "issue"
                ? "Issue this invoice?"
                : "Delete this draft?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {dialog === "issue"
                ? "It gets the next invoice number and becomes read-only. Client and business details are frozen. Mistakes are fixed by voiding and issuing a new invoice."
                : "This draft will be permanently removed."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant={dialog === "delete" ? "destructive" : "default"}
              onClick={() => {
                if (dialog === "issue") run("issue")
                else
                  remove.mutate(undefined, {
                    onSuccess: () => {
                      toast.success("Draft deleted")
                      router.push(`/${slug}/invoices`)
                    },
                    onError: (e) => toast.error(errorMessage(e)),
                  })
                setDialog(null)
              }}
            >
              {dialog === "issue" ? "Issue" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

/**
 * No active payment method takes this currency, so the PDF, the email and
 * the client portal show the client no way to pay.
 */
function NoPaymentMethodNotice({
  currency,
  settingsHref,
}: {
  currency: string
  settingsHref: string | null
}) {
  return (
    <div
      role="status"
      className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
    >
      <p className="font-medium">
        Your client won&apos;t see how to pay this invoice
      </p>
      <p className="mt-1">
        None of your payment methods accept {currency}, so the PDF, the email
        and the client portal show no payment details.{" "}
        {settingsHref ? (
          <Link className="font-medium underline" href={settingsHref}>
            Add one for {currency} in Payment methods
          </Link>
        ) : (
          `Ask an owner or admin to add one for ${currency} in Settings → Payment methods.`
        )}
      </p>
    </div>
  )
}
