"use client"

import type { UseMutationResult } from "@tanstack/react-query"
import { Button } from "@workspace/ui/components/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import { Textarea } from "@workspace/ui/components/textarea"
import * as React from "react"
import { toast } from "sonner"

import { Field } from "@/components/form/field"
import { errorMessage } from "@/lib/api"

/** Admin actions that need a reason for the audit log. */
export function ReasonField({
  id,
  value,
  onChange,
  placeholder,
}: {
  id: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
}) {
  return (
    <Field label="Reason" htmlFor={id} hint="Kept in the audit log.">
      <Textarea
        id={id}
        rows={2}
        required
        minLength={3}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  )
}

export function ReasonDialog({
  open,
  onClose,
  title,
  description,
  submit,
  mutation,
  done,
}: {
  open: boolean
  onClose: () => void
  title: string
  description: string
  submit: string
  mutation: UseMutationResult<unknown, Error, string>
  done: string
}) {
  const [reason, setReason] = React.useState("")
  React.useEffect(() => {
    if (open) setReason("")
  }, [open])
  const formId = `reason-${submit.toLowerCase().replace(/\s/g, "-")}`
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          id={formId}
          onSubmit={(e) => {
            e.preventDefault()
            mutation.mutate(reason, {
              onSuccess: () => {
                toast.success(done)
                onClose()
              },
              onError: (err) => toast.error(errorMessage(err)),
            })
          }}
        >
          <ReasonField id={`${formId}-r`} value={reason} onChange={setReason} />
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={mutation.isPending || reason.trim().length < 3}
          >
            {submit}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
