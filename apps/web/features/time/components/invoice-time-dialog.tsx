"use client"

import { formatDuration } from "@workspace/contracts"
import { Button } from "@workspace/ui/components/button"
import { Checkbox } from "@workspace/ui/components/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import { useRouter } from "next/navigation"
import * as React from "react"
import { toast } from "sonner"

import { DateInput } from "@/components/form/date-input"
import { Field } from "@/components/form/field"
import { useWorkspaceStore } from "@/features/workspace"
import { errorMessage } from "@/lib/api"
import { money } from "@/lib/format"

import { useInvoiceFromTime } from "../api/mutations"
import { useInvoiceFromTimePreview } from "../api/queries"

/**
 * Invoice a project's unbilled time: optionally limit it to dates, untick
 * entries to leave out, and see the lines and total the draft will get
 * (a server preview) before creating it.
 */
export function InvoiceTimeDialog({
  projectId,
  locale,
  open,
  onOpenChange,
}: {
  projectId: string
  locale?: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const slug = useWorkspaceStore((s) => s.workspace?.slug)
  const [from, setFrom] = React.useState<string | null>(null)
  const [to, setTo] = React.useState<string | null>(null)
  // null = every entry in the range.
  const [picked, setPicked] = React.useState<string[] | null>(null)
  const badRange = Boolean(from && to && from > to)
  const body =
    open && !badRange
      ? {
          projectId,
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
          ...(picked ? { entryIds: picked } : {}),
        }
      : null
  const preview = useInvoiceFromTimePreview(body)
  const create = useInvoiceFromTime()
  const v = preview.data
  const entries = v?.entries ?? []
  const chosen = new Set(
    picked ?? entries.filter((e) => e.selected).map((e) => e.id)
  )
  const fmt = (n: number) => money(n, v?.currency ?? "USD", locale)

  const toggle = (id: string) => {
    const all = entries.map((e) => e.id)
    const next = new Set(picked ?? all)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setPicked(next.size === all.length ? null : all.filter((x) => next.has(x)))
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Invoice time</DialogTitle>
          <DialogDescription>
            Creates a draft invoice from billable, unbilled time. You can change
            it before you issue it.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-3">
          <Field label="From" htmlFor="inv-time-from">
            <DateInput
              id="inv-time-from"
              value={from}
              placeholder="Any date"
              onChange={(d) => {
                setFrom(d || null)
                setPicked(null)
              }}
            />
          </Field>
          <Field
            label="To"
            htmlFor="inv-time-to"
            error={badRange ? "The end is before the start" : undefined}
          >
            <DateInput
              id="inv-time-to"
              value={to}
              placeholder="Any date"
              onChange={(d) => {
                setTo(d || null)
                setPicked(null)
              }}
            />
          </Field>
        </div>

        {preview.error && !v ? (
          <p className="text-sm text-destructive">
            {errorMessage(preview.error)}
          </p>
        ) : !v ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : !entries.length ? (
          <p className="text-sm text-muted-foreground">
            No billable, unbilled time{from || to ? " in these dates" : ""}.
          </p>
        ) : (
          <>
            <div className="max-h-64 overflow-y-auto rounded-lg border">
              <ul className="divide-y text-sm">
                {entries.map((e) => (
                  <li key={e.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/50">
                      <Checkbox
                        checked={chosen.has(e.id)}
                        onCheckedChange={() => toggle(e.id)}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">
                          {[e.taskTitle, e.description]
                            .filter(Boolean)
                            .join(" · ") || "No description"}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {[e.entryDate, e.memberName]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                      <span className="text-muted-foreground tabular-nums">
                        {formatDuration(e.billedSeconds)}
                      </span>
                      <span className="w-24 text-right tabular-nums">
                        {e.amount === null ? "No rate" : fmt(e.amount)}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
            <dl className="space-y-1 text-sm">
              {v.lines.map((l, i) => (
                <div key={i} className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">{l.description}</dt>
                  <dd className="tabular-nums">
                    {l.quantity} h × {fmt(l.unitPrice)}
                  </dd>
                </div>
              ))}
              {v.taxTotal ? (
                <div className="flex justify-between border-t pt-1">
                  <dt className="text-muted-foreground">Tax</dt>
                  <dd className="tabular-nums">{fmt(v.taxTotal)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between border-t pt-1 font-medium">
                <dt>Total</dt>
                <dd className="tabular-nums">{fmt(v.total)}</dd>
              </div>
            </dl>
          </>
        )}
        {v?.unapprovedSeconds ? (
          <p className="text-xs text-muted-foreground">
            {formatDuration(v.unapprovedSeconds)} more is waiting for its
            timesheet to be approved, so it isn&apos;t listed.
          </p>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={
              !body ||
              !v?.lines.length ||
              !chosen.size ||
              preview.isFetching ||
              create.isPending
            }
            onClick={() =>
              body &&
              create.mutate(body, {
                onSuccess: (inv) => {
                  toast.success("Draft invoice created from time")
                  router.push(`/${slug}/invoices/${inv.id}`)
                },
                onError: (e) => toast.error(errorMessage(e)),
              })
            }
          >
            {v && chosen.size
              ? `Create draft · ${fmt(v.total)}`
              : "Create draft"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
