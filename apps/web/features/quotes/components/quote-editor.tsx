"use client"

import { depositAmount, documentTotals, type Quote } from "@workspace/contracts"
import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { Textarea } from "@workspace/ui/components/textarea"
import Link from "next/link"
import { useRouter } from "next/navigation"
import * as React from "react"
import { type Control, Controller, useForm, useWatch } from "react-hook-form"
import { toast } from "sonner"

import {
  type DiscountFormValues,
  emptyLine,
  type LineFormValues,
  parseDiscount,
  parseLine,
  toApiLines,
  toDiscountFormValues,
  toLineFormValues,
} from "@/components/documents/line-items"
import {
  LineItemsEditor,
  useLinesValid,
} from "@/components/documents/line-items-editor"
import { DateInput } from "@/components/form/date-input"
import { CurrencySelect } from "@/components/form/currency-select"
import { Field } from "@/components/form/field"
import { useClients } from "@/features/clients"
import { useWorkspaceProfile, useWorkspaceStore } from "@/features/workspace"
import { errorMessage } from "@/lib/api"
import { money } from "@/lib/format"

import { useCreateQuote, useUpdateQuote } from "../api/mutations"

type Values = {
  clientId: string
  title: string
  currency: string | null
  issueDate: string
  validUntil: string
  notes: string
  terms: string
  lines: LineFormValues[]
  /** Deposit due on acceptance, same shape as the discount fields. */
  depositType: DiscountFormValues["discountType"]
  depositValue: string
} & DiscountFormValues

const DEPOSIT_TYPES = {
  none: "No deposit",
  percent: "Deposit %",
  amount: "Deposit amount",
}

const parseDeposit = (
  v: Pick<Values, "depositType" | "depositValue">,
  currency: string
) =>
  parseDiscount(
    { discountType: v.depositType, discountValue: v.depositValue },
    currency
  )

function toValues(q: Quote): Values {
  return {
    clientId: q.clientId,
    title: q.title ?? "",
    currency: q.currency,
    issueDate: q.issueDate,
    validUntil: q.validUntil ?? "",
    notes: q.notes ?? "",
    terms: q.terms ?? "",
    lines: toLineFormValues(q.lines, q.currency),
    ...toDiscountFormValues(q.discount, q.currency),
    ...(() => {
      const d = toDiscountFormValues(q.deposit, q.currency)
      return { depositType: d.discountType, depositValue: d.discountValue }
    })(),
  }
}

/** Create a new draft (no `quote`) or edit an existing draft. */
export function QuoteEditor({
  quote,
  initialClientId,
}: {
  quote?: Quote
  initialClientId?: string
}) {
  const router = useRouter()
  const slug = useWorkspaceStore((s) => s.workspace?.slug)
  const profile = useWorkspaceProfile()
  const clients = useClients({ status: "active", pageSize: 100 })
  const clientOptions = clients.data?.items ?? []
  const create = useCreateQuote()
  const update = useUpdateQuote(quote?.id ?? "")

  const form = useForm<Values>({
    defaultValues: quote
      ? toValues(quote)
      : {
          clientId: initialClientId ?? "",
          title: "",
          currency: null,
          issueDate: "",
          validUntil: "",
          notes: "",
          terms: "",
          lines: [emptyLine()],
          discountType: "none",
          discountValue: "",
          depositType: "none",
          depositValue: "",
        },
  })
  const { register, control, handleSubmit, formState, setValue } = form

  // Default the currency to the client's, else the workspace's (new quotes only).
  const clientId = useWatch({ control, name: "clientId" })
  const chosenCurrency = useWatch({ control, name: "currency" })
  React.useEffect(() => {
    if (quote || formState.dirtyFields.currency) return
    const client = clientOptions.find((c) => c.id === clientId)
    setValue(
      "currency",
      client?.currency ?? profile.data?.defaultCurrency ?? null
    )
  }, [
    quote,
    clientId,
    clientOptions,
    profile.data?.defaultCurrency,
    setValue,
    formState.dirtyFields.currency,
  ])

  // New quotes: first line inherits the workspace default tax rate.
  React.useEffect(() => {
    if (
      !quote &&
      profile.data?.defaultTaxRateBps &&
      !form.getValues("lines.0.taxRate")
    ) {
      setValue("lines.0.taxRate", String(profile.data.defaultTaxRateBps / 100))
    }
  }, [quote, profile.data?.defaultTaxRateBps, setValue, form])

  const currency = chosenCurrency ?? profile.data?.defaultCurrency ?? "USD"
  const valid = useLinesValid(control, currency)
  const locale = profile.data?.locale

  const onSubmit = handleSubmit(async (v) => {
    const apiLines = toApiLines(v.lines, currency)
    if (!apiLines) {
      toast.error("Fix the highlighted line items")
      return
    }
    const discount = parseDiscount(v, currency)
    if (discount === undefined) {
      toast.error("Fix the discount")
      return
    }
    const deposit = parseDeposit(v, currency)
    if (deposit === undefined) {
      toast.error("Fix the deposit")
      return
    }
    const body = {
      clientId: v.clientId,
      title: v.title,
      currency,
      issueDate: v.issueDate || undefined,
      // New quote: blank → API default (issue + 30 days). Editing: blank → no expiry.
      validUntil: v.validUntil || (quote ? null : undefined),
      notes: v.notes,
      terms: v.terms,
      lines: apiLines,
      discount,
      deposit,
    }
    try {
      const saved = quote
        ? await update.mutateAsync(body)
        : await create.mutateAsync(body)
      toast.success(quote ? "Quote saved" : "Draft quote created")
      router.push(`/${slug}/quotes/${saved.id}`)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  })

  if (profile.isPending || clients.isPending)
    return <Skeleton className="h-96 w-full" />

  const clientItems = Object.fromEntries(
    clientOptions.map((c) => [c.id, c.name])
  )
  const pending = create.isPending || update.isPending

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-8">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field
          label="Client"
          htmlFor="clientId"
          error={formState.errors.clientId?.message}
        >
          <Controller
            control={control}
            name="clientId"
            rules={{ required: "Choose a client" }}
            render={({ field }) => (
              <Select
                items={clientItems}
                value={field.value || null}
                onValueChange={(v) => field.onChange(v ?? "")}
              >
                <SelectTrigger id="clientId" className="w-full">
                  <SelectValue placeholder="Select client" />
                </SelectTrigger>
                <SelectContent>
                  {clientOptions.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
          {clientOptions.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No active clients.{" "}
              <Link className="underline" href={`/${slug}/clients`}>
                Add one first
              </Link>
              .
            </p>
          ) : null}
        </Field>
        <Field
          label="Title"
          htmlFor="title"
          hint="Optional, e.g. Website redesign"
        >
          <Input id="title" {...register("title")} />
        </Field>
        <Field label="Currency" htmlFor="currency">
          <Controller
            control={control}
            name="currency"
            render={({ field }) => (
              <CurrencySelect
                id="currency"
                value={field.value}
                onChange={(v) => field.onChange(v)}
              />
            )}
          />
        </Field>
        <Field
          label="Issue date"
          htmlFor="issueDate"
          hint={quote ? undefined : "Blank = today"}
        >
          <Controller
            control={control}
            name="issueDate"
            render={({ field }) => (
              <DateInput
                id="issueDate"
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                placeholder="Today"
              />
            )}
          />
        </Field>
        <Field
          label="Valid until"
          htmlFor="validUntil"
          hint={quote ? undefined : "Blank = 30 days after issue"}
        >
          <Controller
            control={control}
            name="validUntil"
            render={({ field }) => (
              <DateInput
                id="validUntil"
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                placeholder="30 days after issue"
              />
            )}
          />
        </Field>
      </div>

      <LineItemsEditor
        control={control}
        register={register}
        currency={currency}
        locale={locale}
        defaultTaxBps={profile.data?.defaultTaxRateBps}
        submitted={formState.isSubmitted}
      />

      <DepositField control={control} currency={currency} locale={locale} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Notes"
          htmlFor="notes"
          hint="Shown to the client on the quote."
        >
          <Textarea id="notes" rows={4} {...register("notes")} />
        </Field>
        <Field
          label="Terms"
          htmlFor="terms"
          hint="Payment schedule, scope, conditions."
        >
          <Textarea id="terms" rows={4} {...register("terms")} />
        </Field>
      </div>

      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            router.push(
              quote ? `/${slug}/quotes/${quote.id}` : `/${slug}/quotes`
            )
          }
        >
          Cancel
        </Button>
        <Button type="submit" disabled={pending || !valid}>
          {pending ? "Saving…" : quote ? "Save draft" : "Create draft"}
        </Button>
      </div>
    </form>
  )
}

/** Deposit due on acceptance: none, a percent of the total, or an amount. */
function DepositField({
  control,
  currency,
  locale,
}: {
  control: Control<Values>
  currency: string
  locale?: string
}) {
  const [lines, discountType, discountValue, depositType, depositValue] =
    useWatch({
      control,
      name: [
        "lines",
        "discountType",
        "discountValue",
        "depositType",
        "depositValue",
      ],
    })
  const total = documentTotals(
    (lines ?? []).map((l) => {
      const p = parseLine(l, currency)
      return {
        quantity: p.quantity ?? 0,
        unitPrice: p.unitPrice ?? 0,
        taxRateBps: p.taxRateBps ?? 0,
      }
    }),
    parseDiscount({ discountType, discountValue }, currency) ?? null
  ).total
  const deposit = parseDeposit({ depositType, depositValue }, currency)
  const amount = depositAmount(total, deposit ?? null)

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-medium">Deposit</h2>
      <div className="flex flex-wrap items-center gap-2">
        <Controller
          control={control}
          name="depositType"
          render={({ field }) => (
            <Select
              items={DEPOSIT_TYPES}
              value={field.value ?? "none"}
              onValueChange={(v) =>
                field.onChange((v ?? "none") as Values["depositType"])
              }
            >
              <SelectTrigger aria-label="Deposit" className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(DEPOSIT_TYPES).map(([k, label]) => (
                  <SelectItem key={k} value={k}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        {depositType && depositType !== "none" ? (
          <Controller
            control={control}
            name="depositValue"
            render={({ field }) => (
              <Input
                aria-label={
                  depositType === "percent"
                    ? "Deposit percent"
                    : `Deposit amount in ${currency}`
                }
                inputMode="decimal"
                placeholder={depositType === "percent" ? "50" : "0.00"}
                className="w-28"
                aria-invalid={deposit === undefined}
                {...field}
              />
            )}
          />
        ) : null}
        {depositType === "percent" ? (
          <span className="text-sm text-muted-foreground">%</span>
        ) : null}
        {amount > 0 ? (
          <span className="text-sm text-muted-foreground">
            {money(amount, currency, locale)} due when the client accepts
          </span>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">
        When the quote is accepted, a deposit invoice is made for this amount.
        Once it&apos;s paid, it comes off the final invoice.
      </p>
    </section>
  )
}
