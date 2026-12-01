"use client"

import {
  fromMinorUnits,
  type PortfolioService,
  toMinorUnits,
} from "@workspace/contracts"
import { Button } from "@workspace/ui/components/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import { Input } from "@workspace/ui/components/input"
import { Textarea } from "@workspace/ui/components/textarea"
import * as React from "react"
import { toast } from "sonner"

import { CurrencySelect } from "@/components/form/currency-select"
import { Field } from "@/components/form/field"
import { errorMessage } from "@/lib/api"
import { money } from "@/lib/format"

import { useDeleteService, useReorder, useSaveService } from "../api/queries"
import { moved, OrderButtons } from "./order-buttons"

/** The services list: what the business offers, with an optional "from" price. */
export function ServicesEditor({
  services,
  canManage,
  defaultCurrency,
}: {
  services: PortfolioService[]
  canManage: boolean
  defaultCurrency: string
}) {
  const [editing, setEditing] = React.useState<PortfolioService | "new" | null>(
    null
  )
  const reorder = useReorder("services")
  const remove = useDeleteService()

  return (
    <div className="flex flex-col gap-3">
      {services.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          No services yet. Add what you offer, like “Logo design” or “Website”.
        </p>
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border text-sm">
          {services.map((s, i) => (
            <li
              key={s.id}
              className="flex flex-wrap items-center gap-x-2 gap-y-1 p-3"
            >
              <span className="min-w-0 flex-1 basis-full sm:basis-0">
                <span className="block truncate font-medium">{s.title}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {s.fromAmount && s.currency
                    ? `From ${money(s.fromAmount, s.currency)}`
                    : "No price shown"}
                  {s.description ? ` · ${s.description}` : ""}
                </span>
              </span>
              {canManage ? (
                <>
                  <OrderButtons
                    index={i}
                    count={services.length}
                    label={s.title}
                    disabled={reorder.isPending}
                    onMove={(from, to) =>
                      reorder.mutate(
                        moved(services, from, to).map((x) => x.id),
                        { onError: (e) => toast.error(errorMessage(e)) }
                      )
                    }
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setEditing(s)}
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={remove.isPending}
                    onClick={() =>
                      remove.mutate(s.id, {
                        onSuccess: () => toast.success("Service removed"),
                        onError: (e) => toast.error(errorMessage(e)),
                      })
                    }
                  >
                    Remove
                  </Button>
                </>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canManage ? (
        <Button
          variant="outline"
          className="self-start"
          disabled={services.length >= 20}
          onClick={() => setEditing("new")}
        >
          Add service
        </Button>
      ) : null}
      <ServiceDialog
        service={editing}
        position={services.length}
        defaultCurrency={defaultCurrency}
        onClose={() => setEditing(null)}
      />
    </div>
  )
}

function ServiceDialog({
  service,
  position,
  defaultCurrency,
  onClose,
}: {
  service: PortfolioService | "new" | null
  position: number
  defaultCurrency: string
  onClose: () => void
}) {
  const save = useSaveService()
  const [title, setTitle] = React.useState("")
  const [description, setDescription] = React.useState("")
  const [price, setPrice] = React.useState("")
  const [currency, setCurrency] = React.useState(defaultCurrency)
  const existing = service && service !== "new" ? service : null

  React.useEffect(() => {
    if (!service) return
    setTitle(existing?.title ?? "")
    setDescription(existing?.description ?? "")
    const c = existing?.currency ?? defaultCurrency
    setCurrency(c)
    setPrice(existing?.fromAmount ? fromMinorUnits(existing.fromAmount, c) : "")
  }, [service, existing, defaultCurrency])

  const minor = price.trim() ? toMinorUnits(price, currency) : null
  const priceError =
    price.trim() && (minor === null || minor <= 0)
      ? "Enter a positive amount, or leave it empty"
      : undefined

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (priceError || !title.trim()) return
    save.mutate(
      {
        ...(existing ? { id: existing.id } : { position }),
        title: title.trim(),
        description: description.trim() || null,
        fromAmount: minor,
        currency: minor ? currency : null,
      },
      {
        onSuccess: () => {
          toast.success(existing ? "Service saved" : "Service added")
          onClose()
        },
        onError: (err) => toast.error(errorMessage(err)),
      }
    )
  }

  return (
    <Dialog open={Boolean(service)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>
              {existing ? "Edit service" : "Add service"}
            </DialogTitle>
          </DialogHeader>
          <Field label="Title" htmlFor="svc-title">
            <Input
              id="svc-title"
              value={title}
              maxLength={80}
              required
              onChange={(e) => setTitle(e.target.value)}
            />
          </Field>
          <Field
            label="Short description"
            htmlFor="svc-desc"
            hint="Optional, up to 300 characters."
          >
            <Textarea
              id="svc-desc"
              value={description}
              maxLength={300}
              rows={3}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <div className="grid grid-cols-[1fr_8rem] gap-3">
            <Field
              label="From price"
              htmlFor="svc-price"
              error={priceError}
              hint="Optional. Shown as “from …”."
            >
              <Input
                id="svc-price"
                inputMode="decimal"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </Field>
            <Field label="Currency" htmlFor="svc-currency">
              <CurrencySelect
                id="svc-currency"
                value={currency}
                onChange={(c) => setCurrency(c ?? defaultCurrency)}
              />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending || !title.trim()}>
              {save.isPending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
