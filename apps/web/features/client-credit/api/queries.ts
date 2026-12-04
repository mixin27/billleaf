"use client"

import { useQuery } from "@tanstack/react-query"

import { usePermissions } from "@/components/permissions/can"
import { useWorkspaceStore } from "@/features/workspace"
import { api, unwrap } from "@/lib/api"

import { clientCreditKeys } from "./keys"

/** The client's credit balances and history (needs `payment.read`). */
export function useClientCredit(clientId: string | undefined) {
  const workspaceId = useWorkspaceStore((s) => s.workspace?.id)
  const { can } = usePermissions()
  return useQuery({
    queryKey: clientCreditKeys.detail(workspaceId, clientId ?? ""),
    queryFn: () =>
      unwrap(
        api.GET("/v1/clients/{id}/credit", {
          params: { path: { id: clientId! } },
        })
      ),
    enabled: Boolean(workspaceId && clientId) && can("payment.read"),
  })
}
