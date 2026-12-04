"use client"

import {
  CLIENT_CREDIT_KIND_LABELS,
  type ClientCreditEntry,
  toMinorUnits,
} from "@workspace/contracts"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import { Checkbox } from "@workspace/ui/components/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import { Input } from "@workspace/ui/components/input"
import { Skeleton } from "@workspace/ui/components/skeleton"
import Link from "next/link"
import { useRouter } from "next/navigation"
import * as React from "react"
import { toast } from "sonner"

import { Field } from "@/components/form/field"
import { usePermissions } from "@/components/permissions/can"
import { useWorkspaceStore } from "@/features/workspace"
import { errorMessage } from "@/lib/api"
import { formatDate, money } from "@/lib/format"

import {
  useAdjustCredit,
  useAutoApplyCredit,
  useCreateRetainerInvoice,
} from "../api/mutations"
import { useClientCredit } from "../api/queries"

/**
 * Retainer card on the client page (ADR-0029): credit balances, history,
 * "Request top-up" (a draft retainer invoice) and hand adjustments.
 */
export function ClientRetainerCard({
  clientId,
  currency,
  disabled,
  locale,
}: {
  clientId: string
  /** The client's billing currency (for new top-ups and adjustments). */
  currency: string
  disabled?: boolean
  locale?: string
}) {
  const { can } = usePermissions()
  const credit = useClientCredit(clientId)
  const auto = useAutoApplyCredit(clientId)
  const [dialog, setDialog] = React.useState<"topup" | "adjust" | null>(null)
  if (!can("payment.read")) return null

  const data = credit.data
  const balances = data?.balances.filter((b) => b.amount !== 0) ?? []

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-base">Retainer &amp; credit</CardTitle>
        {!disabled ? (
          <div className="flex gap-2">
            {can("payment.record") ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setDialog("adjust")}
              >
                Adjust
              </Button>
            ) : null}
            {can("invoice.create") ? (
              <Button size="sm" onClick={() => setDialog("topup")}>
                Request top-up
              </Button>
            ) : null}
          </div>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {credit.isPending ? (
          <Skeleton className="h-16 w-full" />
        ) : credit.error ? (
          <p className="text-destructive">{credit.error.message}</p>
        ) : (
          <>
            {balances.length ? (
              <div
                className="flex flex-wrap gap-6"
                data-testid="credit-balance"
              >
                {balances.map((b) => (
                  <div key={b.currency}>
                    <p className="text-xs text-muted-foreground">
                      Available ({b.currency})
                    </p>
                    <p className="text-xl font-semibold tabular-nums">
                      {money(b.amount, b.currency, locale)}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-muted-foreground">
                No credit yet. Request a top-up to take a retainer: once the
                client pays it, the money is kept as credit for their invoices.
              </p>
            )}

            <label className="flex items-start gap-2">
              <Checkbox
                checked={data?.autoApplyCredit ?? false}
                disabled={disabled || !can("payment.record") || auto.isPending}
                onCheckedChange={(c) =>
                  auto.mutate(Boolean(c), {
                    onSuccess: () =>
                      toast.success(
                        c
                          ? "Credit will be used on new invoices"
                          : "Credit won't be used automatically"
                      ),
                    onError: (e) => toast.error(errorMessage(e)),
                  })
                }
              />
              <span>
                Use credit automatically on new invoices
                <span className="block text-xs text-muted-foreground">
                  When an invoice is issued, as much credit as it can take is
                  used on it.
                </span>
              </span>
            </label>

            {data?.entries.length ? (
              <CreditHistory entries={data.entries} locale={locale} />
            ) : null}
          </>
        )}
      </CardContent>

      <TopUpDialog
        open={dialog === "topup"}
        onOpenChange={(o) => setDialog(o ? "topup" : null)}
        clientId={clientId}
        currency={currency}
      />
      <AdjustDialog
        open={dialog === "adjust"}
        onOpenChange={(o) => setDialog(o ? "adjust" : null)}
        clientId={clientId}
        currency={currency}
      />
    </Card>
  )
}

function CreditHistory({
  entries,
  locale,
}: {
  entries: ClientCreditEntry[]
  locale?: string
}) {
  const slug = useWorkspaceStore((s) => s.workspace?.slug)
  return (
    <div>
      <p className="mb-2 text-xs font-medium text-muted-foreground">History</p>
      <ul className="flex flex-col divide-y" data-testid="credit-history">
        {entries.slice(0, 20).map((e) => (
          <li
            key={e.id}
            className="flex items-baseline justify-between gap-3 py-2"
          >
            <div className="min-w-0">
              <p>
                {CLIENT_CREDIT_KIND_LABELS[e.kind]}
                {e.invoiceId && e.invoiceNumber ? (
                  <>
                    {" · "}
                    <Link
                      className="underline"
                      href={`/${slug}/invoices/${e.invoiceId}`}
                    >
                      {e.invoiceNumber}
                    </Link>
                  </>
                ) : null}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {formatDate(e.createdAt, locale)}
                {e.note ? ` · ${e.note}` : ""}
              </p>
            </div>
            <span
              className={`shrink-0 tabular-nums ${e.amount < 0 ? "text-muted-foreground" : ""}`}
            >
              {e.amount > 0 ? "+" : ""}
              {money(e.amount, e.currency, locale)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function TopUpDialog({
  open,
  onOpenChange,
  clientId,
  currency,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  clientId: string
  currency: string
}) {
  const router = useRouter()
  const slug = useWorkspaceStore((s) => s.workspace?.slug)
  const create = useCreateRetainerInvoice(clientId)
  const [amount, setAmount] = React.useState("")
  const [description, setDescription] = React.useState("")
  React.useEffect(() => {
    if (open) {
      setAmount("")
      setDescription("")
    }
  }, [open])
  const minor = toMinorUnits(amount, currency)
  const error =
    minor === null || minor <= 0 ? "Enter a positive amount" : undefined

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Request a retainer top-up</DialogTitle>
          <DialogDescription>
            Creates a draft retainer invoice. When the client pays it, the
            payment is kept as credit you can use on their invoices.
          </DialogDescription>
        </DialogHeader>
        <form
          id="topup-form"
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (error || minor === null) return
            create.mutate(
              {
                amount: minor,
                currency,
                description: description.trim() || undefined,
              },
              {
                onSuccess: (inv) => {
                  toast.success("Draft retainer invoice created")
                  onOpenChange(false)
                  router.push(`/${slug}/invoices/${inv.id}`)
                },
                onError: (err) => toast.error(errorMessage(err)),
              }
            )
          }}
        >
          <Field
            label={`Amount (${currency})`}
            htmlFor="topup-amount"
            error={amount ? error : undefined}
          >
            <Input
              id="topup-amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
          <Field
            label="Line description"
            htmlFor="topup-description"
            hint="Blank = “Retainer top-up”"
          >
            <Input
              id="topup-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="topup-form"
            disabled={Boolean(error) || create.isPending}
          >
            Create draft
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function AdjustDialog({
  open,
  onOpenChange,
  clientId,
  currency,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  clientId: string
  currency: string
}) {
  const adjust = useAdjustCredit(clientId)
  const [direction, setDirection] = React.useState<"add" | "remove">("add")
  const [amount, setAmount] = React.useState("")
  const [note, setNote] = React.useState("")
  React.useEffect(() => {
    if (open) {
      setDirection("add")
      setAmount("")
      setNote("")
    }
  }, [open])
  const minor = toMinorUnits(amount, currency)
  const amountError =
    minor === null || minor <= 0 ? "Enter a positive amount" : undefined
  const valid = !amountError && note.trim().length > 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Adjust credit</DialogTitle>
          <DialogDescription>
            For an opening balance, or credit you paid back to the client
            outside Billleaf. The note is kept in the history.
          </DialogDescription>
        </DialogHeader>
        <form
          id="adjust-form"
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (!valid || minor === null) return
            adjust.mutate(
              {
                currency,
                amount: direction === "add" ? minor : -minor,
                note: note.trim(),
              },
              {
                onSuccess: () => {
                  toast.success("Credit adjusted")
                  onOpenChange(false)
                },
                onError: (err) => toast.error(errorMessage(err)),
              }
            )
          }}
        >
          <div className="flex gap-2" role="radiogroup" aria-label="Direction">
            {(["add", "remove"] as const).map((d) => (
              <Button
                key={d}
                type="button"
                role="radio"
                aria-checked={direction === d}
                variant={direction === d ? "default" : "outline"}
                size="sm"
                onClick={() => setDirection(d)}
              >
                {d === "add" ? "Add credit" : "Remove credit"}
              </Button>
            ))}
          </div>
          <Field
            label={`Amount (${currency})`}
            htmlFor="adjust-amount"
            error={amount ? amountError : undefined}
          >
            <Input
              id="adjust-amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
          <Field label="Note" htmlFor="adjust-note">
            <Input
              id="adjust-note"
              placeholder="e.g. Opening balance"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="adjust-form"
            disabled={!valid || adjust.isPending}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
