"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { FlagKey, SaveFlagRule } from "@workspace/contracts"

import { api, unwrap } from "@/lib/api"

/** Feature flags (ADR-0030). */
export const featureKeys = { list: ["admin", "features"] as const }

const path = (key: FlagKey) => ({ params: { path: { key } } })

export function useAdminFeatures() {
  return useQuery({
    queryKey: featureKeys.list,
    queryFn: () => unwrap(api.GET("/v1/admin/features")),
  })
}

export function useSaveFeature() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ key, body }: { key: FlagKey; body: SaveFlagRule }) =>
      unwrap(api.PUT("/v1/admin/features/{key}", { ...path(key), body })),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: featureKeys.list }),
        // The admin's own workspace may change too.
        qc.invalidateQueries({ queryKey: ["workspace"] }),
        qc.invalidateQueries({ queryKey: ["public", "status"] }),
      ]),
  })
}

export function useCheckFeature() {
  return useMutation({
    mutationFn: ({ key, workspace }: { key: FlagKey; workspace: string }) =>
      unwrap(
        api.GET("/v1/admin/features/{key}/check", {
          params: { path: { key }, query: { workspace } },
        })
      ),
  })
}
