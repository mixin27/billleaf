"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import type {
  CreateRetainerInvoiceInput,
  CreditAdjustmentInput,
} from "@workspace/contracts"

import { useWorkspaceStore } from "@/features/workspace"
import { api, unwrap } from "@/lib/api"

import { clientCreditKeys } from "./keys"

/** Credit changes move invoices, the dashboard and the client too. */
function useInvalidate() {
  const qc = useQueryClient()
  const workspaceId = useWorkspaceStore((s) => s.workspace?.id)
  return () =>
    Promise.all(
      [
        clientCreditKeys.all(workspaceId),
        ["invoices", workspaceId],
        ["clients", workspaceId],
        ["dashboard", workspaceId],
        ["payments", workspaceId],
      ].map((queryKey) => qc.invalidateQueries({ queryKey }))
    )
}

const path = (id: string) => ({ params: { path: { id } } })

export function useApplyCredit(invoiceId: string) {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: (amount: number) =>
      unwrap(
        api.POST("/v1/invoices/{id}/apply-credit", {
          ...path(invoiceId),
          body: { amount },
        })
      ),
    onSuccess: invalidate,
  })
}

export function useReleaseCredit(invoiceId: string) {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: () =>
      unwrap(api.DELETE("/v1/invoices/{id}/credit", path(invoiceId))),
    onSuccess: invalidate,
  })
}

export function useAdjustCredit(clientId: string) {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: (body: CreditAdjustmentInput) =>
      unwrap(
        api.POST("/v1/clients/{id}/credit/adjustments", {
          ...path(clientId),
          body,
        })
      ),
    onSuccess: invalidate,
  })
}

export function useCreateRetainerInvoice(clientId: string) {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: (body: CreateRetainerInvoiceInput) =>
      unwrap(
        api.POST("/v1/clients/{id}/retainer-invoices", {
          ...path(clientId),
          body: body as never,
        })
      ),
    onSuccess: invalidate,
  })
}

/** "Use credit automatically on new invoices" for the client. */
export function useAutoApplyCredit(clientId: string) {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: (autoApplyCredit: boolean) =>
      unwrap(
        api.PATCH("/v1/clients/{id}", {
          ...path(clientId),
          body: { autoApplyCredit } as never,
        })
      ),
    onSuccess: invalidate,
  })
}
