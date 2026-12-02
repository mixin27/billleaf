"use client"

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import type {
  CreateTimeShareInput,
  UpdateTimeShareInput,
} from "@workspace/contracts"

import { useWorkspaceStore } from "@/features/workspace"
import { api, unwrap } from "@/lib/api"

const sharesKey = (ws: string | undefined) => ["time", ws, "shares"] as const

/** Time reports shared by link (ADR-0026). */
export function useTimeShares(enabled = true) {
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  return useQuery({
    queryKey: sharesKey(ws),
    queryFn: () => unwrap(api.GET("/v1/time-shares")),
    enabled: Boolean(ws) && enabled,
  })
}

function useInvalidateShares() {
  const qc = useQueryClient()
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  return () => qc.invalidateQueries({ queryKey: sharesKey(ws) })
}

export function useCreateTimeShare() {
  const invalidate = useInvalidateShares()
  return useMutation({
    mutationFn: (body: CreateTimeShareInput) =>
      unwrap(api.POST("/v1/time-shares", { body: body as never })),
    onSuccess: invalidate,
  })
}

export function useUpdateTimeShare() {
  const invalidate = useInvalidateShares()
  return useMutation({
    mutationFn: ({ id, ...body }: UpdateTimeShareInput & { id: string }) =>
      unwrap(
        api.PATCH("/v1/time-shares/{id}", {
          params: { path: { id } },
          body: body as never,
        })
      ),
    onSuccess: invalidate,
  })
}

export function useRevokeTimeShare() {
  const invalidate = useInvalidateShares()
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(
        api.POST("/v1/time-shares/{id}/revoke", { params: { path: { id } } })
      ),
    onSuccess: invalidate,
  })
}

export function useDeleteTimeShare() {
  const invalidate = useInvalidateShares()
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(api.DELETE("/v1/time-shares/{id}", { params: { path: { id } } })),
    onSuccess: invalidate,
  })
}

/** A shared report as anyone with the link sees it. */
export function usePublicTimeReport(token: string, page: number) {
  return useQuery({
    queryKey: ["public-time-share", token, page],
    queryFn: () =>
      unwrap(
        api.GET("/v1/public/time-shares/{token}", {
          params: { path: { token }, query: { page } },
        })
      ),
    placeholderData: keepPreviousData,
    retry: false,
  })
}
