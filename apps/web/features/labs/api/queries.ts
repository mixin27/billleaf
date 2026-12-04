"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { FlagKey } from "@workspace/contracts"

import { useWorkspaceStore } from "@/features/workspace"
import { api, unwrap } from "@/lib/api"

export const labsKeys = {
  list: (workspaceId: string | undefined) => ["labs", workspaceId] as const,
}

/** Betas this workspace may turn on itself (ADR-0030). */
export function useLabs() {
  const workspaceId = useWorkspaceStore((s) => s.workspace?.id)
  return useQuery({
    queryKey: labsKeys.list(workspaceId),
    queryFn: () => unwrap(api.GET("/v1/labs")),
    enabled: Boolean(workspaceId),
  })
}

export function useSetLabs() {
  const qc = useQueryClient()
  const workspaceId = useWorkspaceStore((s) => s.workspace?.id)
  return useMutation({
    mutationFn: ({ key, enabled }: { key: FlagKey; enabled: boolean }) =>
      unwrap(
        api.PUT("/v1/labs/{key}", {
          params: { path: { key } },
          body: { enabled },
        })
      ),
    onSuccess: (data) =>
      Promise.all([
        qc.setQueryData(labsKeys.list(workspaceId), data),
        // useFeature() reads /v1/me.
        qc.invalidateQueries({ queryKey: ["workspace", "me"] }),
      ]),
  })
}
