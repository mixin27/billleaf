"use client"

import {
  bccEmailsSchema,
  ccEmailsSchema,
  splitEmails,
} from "@workspace/contracts"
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
import { Textarea } from "@workspace/ui/components/textarea"
import { PlusSignIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import * as React from "react"

import { Field } from "@/components/form/field"
import { useClient } from "@/features/clients"
import { useWorkspaceProfile } from "@/features/workspace"

export interface SendInput {
  to?: string
  /** Left out when the defaults couldn't be loaded: the API applies them. */
  cc?: string[]
  bcc?: string[]
  message?: string
}

const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * Recipient, copies and an optional message for emailing a document PDF.
 * CC starts with the client's saved CC, BCC with the workspace's
 * "always BCC"; the client's other contacts are one click away.
 */
export function SendDialog({
  open,
  onOpenChange,
  title,
  clientId,
  defaultTo,
  pending,
  onSend,
  notice,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  /** The document's client: its saved CC and contacts. */
  clientId?: string
  defaultTo?: string | null
  pending: boolean
  onSend: (input: SendInput) => void
  /** Shown above the form, e.g. a warning about the document. */
  notice?: React.ReactNode
}) {
  const client = useClient(clientId ?? "")
  const profile = useWorkspaceProfile()
  const clientCc = clientId ? client.data?.emailCc : undefined
  const workspaceBcc = profile.data?.emailBcc

  const [to, setTo] = React.useState("")
  const [cc, setCc] = React.useState("")
  const [bcc, setBcc] = React.useState("")
  const [showBcc, setShowBcc] = React.useState(false)
  const [message, setMessage] = React.useState("")
  // Only send cc/bcc once we know the defaults or the user typed some, so
  // a slow load never sends "no copies" by mistake.
  const [ccTouched, setCcTouched] = React.useState(false)
  const [bccTouched, setBccTouched] = React.useState(false)
  const [errors, setErrors] = React.useState<{ cc?: string; bcc?: string }>({})

  React.useEffect(() => {
    if (!open) return
    setTo(defaultTo ?? "")
    setMessage("")
    setCcTouched(false)
    setBccTouched(false)
    setErrors({})
  }, [open, defaultTo])
  React.useEffect(() => {
    if (open && !ccTouched) setCc((clientCc ?? []).join(", "))
  }, [open, clientCc, ccTouched])
  React.useEffect(() => {
    if (open && !bccTouched) {
      setBcc((workspaceBcc ?? []).join(", "))
      setShowBcc(Boolean(workspaceBcc?.length))
    }
  }, [open, workspaceBcc, bccTouched])

  const ccList = splitEmails(cc)
  const recipient = to.trim() || defaultTo || ""
  const suggestions = (client.data?.contacts ?? [])
    .filter((c) => c.email)
    .filter(
      (c) =>
        !(recipient && same(c.email!, recipient)) &&
        !ccList.some((e) => same(e, c.email!))
    )

  function addCc(email: string) {
    setCc([...ccList, email].join(", "))
    setCcTouched(true)
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const ccParsed = ccEmailsSchema.safeParse(ccList)
    const bccParsed = bccEmailsSchema.safeParse(splitEmails(bcc))
    const next = {
      cc: ccParsed.success
        ? undefined
        : (ccParsed.error.issues[0]?.message ?? "Check the addresses"),
      bcc: bccParsed.success
        ? undefined
        : (bccParsed.error.issues[0]?.message ?? "Check the addresses"),
    }
    setErrors(next)
    if (!ccParsed.success || !bccParsed.success) return
    const ccKnown = ccTouched || !clientId || clientCc !== undefined
    const bccKnown = bccTouched || workspaceBcc !== undefined
    onSend({
      to: to.trim() || undefined,
      ...(ccKnown ? { cc: ccParsed.data } : {}),
      ...(bccKnown ? { bcc: bccParsed.data } : {}),
      message: message.trim() || undefined,
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            The PDF is attached. Replies go to your workspace email.
          </DialogDescription>
        </DialogHeader>
        {notice}
        <form id="send-form" className="grid gap-4" onSubmit={submit}>
          <Field
            label="To"
            htmlFor="send-to"
            hint="Leave blank to use the client's primary contact."
          >
            <Input
              id="send-to"
              type="email"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </Field>
          <Field
            label="CC"
            htmlFor="send-cc"
            error={errors.cc}
            hint="Separate addresses with commas. Everyone sees who's copied."
            badge={
              showBcc ? null : (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="ml-auto h-auto p-0 text-xs"
                  onClick={() => setShowBcc(true)}
                >
                  Add BCC
                </Button>
              )
            }
          >
            <Input
              id="send-cc"
              value={cc}
              placeholder="accounts@client.com"
              onChange={(e) => {
                setCc(e.target.value)
                setCcTouched(true)
              }}
            />
            {suggestions.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {suggestions.map((c) => (
                  <Button
                    key={c.id}
                    type="button"
                    variant="outline"
                    size="xs"
                    title={c.email!}
                    onClick={() => addCc(c.email!)}
                  >
                    <HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} />
                    {c.name}
                  </Button>
                ))}
              </div>
            ) : null}
          </Field>
          {showBcc ? (
            <Field
              label="BCC"
              htmlFor="send-bcc"
              error={errors.bcc}
              hint="Hidden copies. Set an address to always BCC in Settings → General."
            >
              <Input
                id="send-bcc"
                value={bcc}
                onChange={(e) => {
                  setBcc(e.target.value)
                  setBccTouched(true)
                }}
              />
            </Field>
          ) : null}
          <Field
            label="Message"
            htmlFor="send-message"
            hint="Optional, shown above the summary."
          >
            <Textarea
              id="send-message"
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </Field>
        </form>
        <DialogFooter>
          <Button
            variant="outline"
            type="button"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button type="submit" form="send-form" disabled={pending}>
            {pending ? "Sending…" : "Send email"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
