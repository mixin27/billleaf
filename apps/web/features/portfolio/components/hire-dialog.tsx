"use client"

import {
  ArrowRight01Icon,
  CheckmarkCircle02Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { HIRE_BUDGETS, type HireBudget } from "@workspace/contracts"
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { Textarea } from "@workspace/ui/components/textarea"
import * as React from "react"

import { Field } from "@/components/form/field"
import { env } from "@/lib/env"

type State = "form" | "sending" | "sent"

/**
 * "Hire me" on the public page: a short form that lands in the owner's
 * inbox. It fetches a timed token when it opens and has a hidden field
 * people never fill (ADR-0022); the answer is the same whatever happens to
 * the request, so it always ends with "sent".
 */
export function HireMeButton({
  handle,
  name,
  intro,
}: {
  handle: string
  name: string
  intro: string | null
}) {
  const [open, setOpen] = React.useState(false)
  const [state, setState] = React.useState<State>("form")
  const [token, setToken] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [v, setV] = React.useState({
    name: "",
    email: "",
    company: "",
    message: "",
    budget: "" as HireBudget | "",
    website: "",
  })
  const set = (patch: Partial<typeof v>) => setV((p) => ({ ...p, ...patch }))
  const base = `${env.NEXT_PUBLIC_API_URL}/v1/public/portfolio/${handle}`

  React.useEffect(() => {
    if (!open || state !== "form") return
    setToken(null)
    fetch(`${base}/hire-token`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { token: string } | null) => setToken(j?.token ?? null))
      .catch(() => setToken(null))
  }, [open, state, base])

  const emailOk = /^\S+@\S+\.\S+$/.test(v.email.trim())
  const ready =
    v.name.trim() && emailOk && v.message.trim().length >= 10 && token

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!ready) {
      setError(
        !v.name.trim()
          ? "Enter your name"
          : !emailOk
            ? "Enter an email address"
            : v.message.trim().length < 10
              ? "Tell them a little about the work"
              : "Still getting the form ready. Try again in a moment."
      )
      return
    }
    setError(null)
    setState("sending")
    try {
      const res = await fetch(`${base}/hire`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: v.name.trim(),
          email: v.email.trim(),
          company: v.company.trim() || null,
          message: v.message.trim(),
          budget: v.budget || null,
          website: v.website,
          token,
        }),
      })
      if (res.status === 429) {
        setError("Too many requests from here. Try again later.")
        setState("form")
        return
      }
      if (!res.ok) {
        setError("Couldn't send it. Check the form and try again.")
        setState("form")
        return
      }
      setState("sent")
    } catch {
      setError("Couldn't reach Billleaf. Check your connection.")
      setState("form")
    }
  }

  return (
    <>
      <Button
        size="lg"
        className="self-center bg-emerald-600 text-white hover:bg-emerald-700 sm:self-start"
        onClick={() => {
          setState("form")
          setOpen(true)
        }}
      >
        Hire {name}
        <HugeiconsIcon icon={ArrowRight01Icon} size={18} aria-hidden />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-md">
          {state === "sent" ? (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <HugeiconsIcon
                icon={CheckmarkCircle02Icon}
                size={48}
                className="text-emerald-600"
                aria-hidden
              />
              <DialogTitle>Message sent</DialogTitle>
              <DialogDescription>
                {name} will reply to {v.email.trim()}.
              </DialogDescription>
              <Button variant="outline" onClick={() => setOpen(false)}>
                Close
              </Button>
            </div>
          ) : (
            <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
              <DialogHeader>
                <DialogTitle>Work with {name}</DialogTitle>
                <DialogDescription>
                  {intro ?? "Tell them what you need. They'll reply by email."}
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Your name" htmlFor="hire-name">
                  <Input
                    id="hire-name"
                    autoComplete="name"
                    maxLength={100}
                    value={v.name}
                    onChange={(e) => set({ name: e.target.value })}
                  />
                </Field>
                <Field label="Email" htmlFor="hire-email">
                  <Input
                    id="hire-email"
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                    value={v.email}
                    onChange={(e) => set({ email: e.target.value })}
                  />
                </Field>
              </div>
              <Field label="Company" htmlFor="hire-company" hint="Optional.">
                <Input
                  id="hire-company"
                  autoComplete="organization"
                  maxLength={120}
                  value={v.company}
                  onChange={(e) => set({ company: e.target.value })}
                />
              </Field>
              <Field label="What do you need?" htmlFor="hire-message">
                <Textarea
                  id="hire-message"
                  rows={5}
                  maxLength={1000}
                  value={v.message}
                  onChange={(e) => set({ message: e.target.value })}
                />
              </Field>
              <Field label="Size" htmlFor="hire-budget" hint="Optional.">
                <Select
                  items={HIRE_BUDGETS}
                  value={v.budget || null}
                  onValueChange={(b) =>
                    set({ budget: (b as HireBudget) ?? "" })
                  }
                >
                  <SelectTrigger id="hire-budget" className="w-full">
                    <SelectValue placeholder="Pick one" />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(HIRE_BUDGETS).map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              {/* People never see or fill this; bots do (ADR-0022). */}
              <div
                aria-hidden
                className="absolute -left-[9999px] h-0 overflow-hidden"
              >
                <label htmlFor="hire-website">Website</label>
                <input
                  id="hire-website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={v.website}
                  onChange={(e) => set({ website: e.target.value })}
                />
              </div>
              {error ? (
                <p className="text-sm text-destructive" role="alert">
                  {error}
                </p>
              ) : null}
              <p className="text-xs text-muted-foreground">
                Your message and email go to {name} only.
              </p>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={state === "sending"}>
                  {state === "sending" ? "Sending…" : "Send"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
