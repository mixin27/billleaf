import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { Permission } from "@workspace/contracts"

import { api, unwrap } from "@/lib/api"
import { useWorkspaceStore } from "@/stores/workspace-store"

/** You in the active workspace: permissions and plan (GET /v1/me). */
export function useMe() {
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  return useQuery({
    queryKey: ["me", ws],
    queryFn: () => unwrap(api.GET("/v1/me")),
    enabled: Boolean(ws),
    staleTime: 5 * 60_000,
  })
}

/** Whether you have a permission here (false while loading). */
export function useCan() {
  const me = useMe()
  return (permission: Permission) =>
    me.data?.permissions.includes(permission) ?? false
}

const emailPrefsKey = ["me", "email-preferences"] as const

/** Your choice about product news from Billleaf (not workspace-scoped). */
export function useEmailPreferences() {
  return useQuery({
    queryKey: emailPrefsKey,
    queryFn: () => unwrap(api.GET("/v1/me/email-preferences")),
  })
}

export function useSetEmailPreferences() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (marketing: boolean) =>
      unwrap(api.PUT("/v1/me/email-preferences", { body: { marketing } })),
    onSuccess: (data) => qc.setQueryData(emailPrefsKey, data),
  })
}
