"use client"

import { fromMinorUnits, toMinorUnits } from "@workspace/contracts"
import { Button } from "@workspace/ui/components/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import { Input } from "@workspace/ui/components/input"
import * as React from "react"
import { toast } from "sonner"

import { Field } from "@/components/form/field"
import { errorMessage } from "@/lib/api"
import { money } from "@/lib/format"

import { useApplyCredit } from "../api/mutations"

/**
 * Use some of the client's credit on an issued invoice. It lowers the
 * amount due; it is not a payment, so no receipt is made.
 */
export function ApplyCreditDialog({
  open,
  onOpenChange,
  invoice,
  available,
  locale,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  invoice: {
    id: string
    number: string | null
    currency: string
    amountDue: number
  }
  /** The client's credit balance in the invoice's currency. */
  available: number
  locale?: string
}) {
  const apply = useApplyCredit(invoice.id)
  const max = Math.max(0, Math.min(available, invoice.amountDue))
  const [amount, setAmount] = React.useState("")

  React.useEffect(() => {
    if (open) setAmount(fromMinorUnits(max, invoice.currency))
  }, [open, max, invoice.currency])

  const fmt = (v: number) => money(v, invoice.currency, locale)
  const minor = toMinorUnits(amount, invoice.currency)
  const error =
    minor === null || minor <= 0
      ? "Enter a positive amount"
      : minor > invoice.amountDue
        ? `More than the ${fmt(invoice.amountDue)} due`
        : minor > available
          ? `The client has ${fmt(available)} of credit`
          : undefined

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Use credit on {invoice.number}</DialogTitle>
          <DialogDescription>
            The client has {fmt(available)} of credit and{" "}
            {fmt(invoice.amountDue)} is due. Credit lowers the amount due; it
            isn&apos;t a new payment, so no receipt is made.
          </DialogDescription>
        </DialogHeader>
        <form
          id="apply-credit-form"
          onSubmit={(e) => {
            e.preventDefault()
            if (error || minor === null) return
            apply.mutate(minor, {
              onSuccess: (inv) => {
                toast.success(
                  inv.amountDue > 0
                    ? `${fmt(minor)} of credit used`
                    : `${fmt(minor)} of credit used · invoice paid`
                )
                onOpenChange(false)
              },
              onError: (err) => toast.error(errorMessage(err)),
            })
          }}
        >
          <Field
            label={`Amount (${invoice.currency})`}
            htmlFor="credit-amount"
            error={amount ? error : undefined}
          >
            <Input
              id="credit-amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="apply-credit-form"
            disabled={Boolean(error) || apply.isPending}
          >
            Use credit
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
