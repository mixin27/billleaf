"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { SaveNoticeInput, SetMaintenanceInput } from "@workspace/contracts"

import { api, unwrap } from "@/lib/api"

/** Site notices and maintenance mode. */
export const noticeKeys = {
  list: ["admin", "notices"] as const,
  maintenance: ["admin", "maintenance"] as const,
}

const path = (id: string) => ({ params: { path: { id } } })

export function useNotices() {
  return useQuery({
    queryKey: noticeKeys.list,
    queryFn: () => unwrap(api.GET("/v1/admin/notices")),
  })
}

function useInvalidate() {
  const qc = useQueryClient()
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: noticeKeys.list }),
      qc.invalidateQueries({ queryKey: ["public", "status"] }),
    ])
}

export function useSaveNotice() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: SaveNoticeInput }) =>
      id
        ? unwrap(api.PUT("/v1/admin/notices/{id}", { ...path(id), body }))
        : unwrap(api.POST("/v1/admin/notices", { body })),
    onSuccess: invalidate,
  })
}

export function useEndNotice() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(api.POST("/v1/admin/notices/{id}/end", path(id))),
    onSuccess: invalidate,
  })
}

export function useDeleteNotice() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(api.DELETE("/v1/admin/notices/{id}", path(id))),
    onSuccess: invalidate,
  })
}

export function useMaintenance() {
  return useQuery({
    queryKey: noticeKeys.maintenance,
    queryFn: () => unwrap(api.GET("/v1/admin/maintenance")),
  })
}

export function useSetMaintenance() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: SetMaintenanceInput) =>
      unwrap(api.PUT("/v1/admin/maintenance", { body })),
    onSuccess: (data) => {
      qc.setQueryData(noticeKeys.maintenance, data)
      void qc.invalidateQueries({ queryKey: ["public", "status"] })
    },
  })
}
