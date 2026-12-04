import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { api, unwrap } from "@/lib/api"
import { useWorkspaceStore } from "@/stores/workspace-store"

const useWs = () => useWorkspaceStore((s) => s.workspace?.id)

/** Same keys as the web (`apps/web/features/client-credit/api/keys.ts`). */
export const clientCreditKeys = {
  all: (ws: string | undefined) => ["client-credit", ws] as const,
  detail: (ws: string | undefined, clientId: string) =>
    ["client-credit", ws, clientId] as const,
}

/** The client's credit balances and history (ADR-0029; needs payment.read). */
export function useClientCredit(clientId: string | undefined, enabled = true) {
  const ws = useWs()
  return useQuery({
    queryKey: clientCreditKeys.detail(ws, clientId ?? ""),
    queryFn: () =>
      unwrap(
        api.GET("/v1/clients/{id}/credit", {
          params: { path: { id: clientId! } },
        })
      ),
    enabled: Boolean(ws && clientId) && enabled,
  })
}

function useInvalidate() {
  const qc = useQueryClient()
  const ws = useWs()
  return () =>
    Promise.all(
      [
        clientCreditKeys.all(ws),
        ["invoices", ws],
        ["clients", ws],
        ["dashboard", ws],
        ["payments", ws],
      ].map((queryKey) => qc.invalidateQueries({ queryKey }))
    )
}

/** Use credit on an issued invoice (needs payment.record). */
export function useApplyCredit(invoiceId: string) {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: (amount: number) =>
      unwrap(
        api.POST("/v1/invoices/{id}/apply-credit", {
          params: { path: { id: invoiceId } },
          body: { amount },
        })
      ),
    onSettled: invalidate,
  })
}

/** Take the credit back off an invoice. */
export function useReleaseCredit(invoiceId: string) {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: () =>
      unwrap(
        api.DELETE("/v1/invoices/{id}/credit", {
          params: { path: { id: invoiceId } },
        })
      ),
    onSettled: invalidate,
  })
}
