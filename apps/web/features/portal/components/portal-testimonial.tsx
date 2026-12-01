"use client"

import { Comment01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { Button } from "@workspace/ui/components/button"
import { Card, CardContent } from "@workspace/ui/components/card"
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
import { Label } from "@workspace/ui/components/label"
import { Textarea } from "@workspace/ui/components/textarea"
import * as React from "react"
import { toast } from "sonner"

import { Field } from "@/components/form/field"
import { errorMessage } from "@/lib/api"

import {
  usePortalTestimonial,
  useRemovePortalTestimonial,
  useSavePortalTestimonial,
} from "../api/queries"

/**
 * Asks a paying client for a few words for the business's public page
 * (ADR-0022), then shows where their testimonial stands. Nothing until an
 * invoice is paid in full.
 */
export function PortalTestimonialCard({ slug }: { slug: string }) {
  const q = usePortalTestimonial(slug)
  const remove = useRemovePortalTestimonial(slug)
  const [open, setOpen] = React.useState(false)
  const data = q.data
  if (!data?.canWrite) return null
  const t = data.testimonial
  const business = data.businessName

  const withdraw = (approved: boolean) =>
    remove.mutate(undefined, {
      onSuccess: () =>
        toast.success(
          approved ? `${business} will take it down` : "Testimonial withdrawn"
        ),
      onError: (e) => toast.error(errorMessage(e)),
    })

  let title: string
  let body: string
  let actions: React.ReactNode
  switch (t?.status) {
    case undefined:
      title = `Enjoyed working with ${business}?`
      body = `A sentence or two about the work helps them find more clients like you. It's shown on their public page only with your OK.`
      actions = <Button onClick={() => setOpen(true)}>Leave a few words</Button>
      break
    case "pending":
      title = "Thanks for your words"
      body = `${business} will see them and choose whether to show them. You can still change them until then.`
      actions = (
        <>
          <Button variant="outline" onClick={() => setOpen(true)}>
            Edit
          </Button>
          <Button
            variant="ghost"
            disabled={remove.isPending}
            onClick={() => withdraw(false)}
          >
            Withdraw
          </Button>
        </>
      )
      break
    case "approved":
      title = `Your words are on ${business}'s page`
      body = "Thank you. If you'd rather they came down, ask and they'll know."
      actions = (
        <Button
          variant="ghost"
          disabled={remove.isPending}
          onClick={() => withdraw(true)}
        >
          Ask to remove it
        </Button>
      )
      break
    case "removal_requested":
      title = "You asked for your testimonial to be removed"
      body = `${business} has been told.`
      actions = null
      break
    default:
      title = "Thanks for your words"
      body = `${business} has them.`
      actions = null
  }

  return (
    <>
      <Card className="border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30">
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <HugeiconsIcon
            icon={Comment01Icon}
            size={28}
            className="shrink-0 text-emerald-600"
            aria-hidden
          />
          <div className="flex-1 text-sm">
            <p className="font-medium">{title}</p>
            <p className="text-muted-foreground">{body}</p>
            {t ? (
              <blockquote className="mt-2 border-l-2 pl-3 whitespace-pre-line">
                {t.body}
              </blockquote>
            ) : null}
          </div>
          {actions ? <div className="flex gap-2">{actions}</div> : null}
        </CardContent>
      </Card>
      <TestimonialDialog
        slug={slug}
        business={business}
        open={open}
        onOpenChange={setOpen}
        initial={t}
      />
    </>
  )
}

function TestimonialDialog({
  slug,
  business,
  open,
  onOpenChange,
  initial,
}: {
  slug: string
  business: string
  open: boolean
  onOpenChange: (open: boolean) => void
  initial: {
    body: string
    authorName: string
    authorRole: string | null
  } | null
}) {
  const save = useSavePortalTestimonial(slug)
  const [v, setV] = React.useState({ body: "", authorName: "", authorRole: "" })
  const [consent, setConsent] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  React.useEffect(() => {
    if (!open) return
    setV({
      body: initial?.body ?? "",
      authorName: initial?.authorName ?? "",
      authorRole: initial?.authorRole ?? "",
    })
    setConsent(Boolean(initial))
    setError(null)
  }, [open, initial])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const problem =
      v.body.trim().length < 10
        ? "A sentence or two, please"
        : !v.authorName.trim()
          ? "Enter your name"
          : !consent
            ? "Tick the box to agree"
            : null
    if (problem) {
      setError(problem)
      return
    }
    save.mutate(
      {
        body: v.body.trim(),
        authorName: v.authorName.trim(),
        authorRole: v.authorRole.trim() || null,
        consent: true,
      },
      {
        onSuccess: () => {
          toast.success(`Sent to ${business}`)
          onOpenChange(false)
        },
        onError: (err) => setError(errorMessage(err)),
      }
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>A few words for {business}</DialogTitle>
            <DialogDescription>
              What was it like to work together? Keep it short; it may appear on
              their public page.
            </DialogDescription>
          </DialogHeader>
          <Field
            label="Your words"
            htmlFor="tm-body"
            hint={`${v.body.length}/500`}
          >
            <Textarea
              id="tm-body"
              rows={5}
              maxLength={500}
              value={v.body}
              onChange={(e) => setV({ ...v, body: e.target.value })}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Your name" htmlFor="tm-name">
              <Input
                id="tm-name"
                maxLength={80}
                value={v.authorName}
                onChange={(e) => setV({ ...v, authorName: e.target.value })}
              />
            </Field>
            <Field label="Role" htmlFor="tm-role" hint="Optional.">
              <Input
                id="tm-role"
                maxLength={80}
                placeholder="Owner, Corner Café"
                value={v.authorRole}
                onChange={(e) => setV({ ...v, authorRole: e.target.value })}
              />
            </Field>
          </div>
          <Label className="flex items-start gap-2 font-normal">
            <Checkbox
              checked={consent}
              onCheckedChange={(c) => setConsent(Boolean(c))}
            />
            <span className="text-sm">
              {business} may show this, with my name and role, on their public
              page.
            </span>
          </Label>
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Sending…" : "Send"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
