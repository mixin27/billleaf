"use client"

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import type {
  BroadcastAudienceCountQuery,
  BroadcastRecipientsQuery,
  SaveBroadcastInput,
  SendBroadcastInput,
} from "@workspace/contracts"

import { api, unwrap } from "@/lib/api"

/** Admin broadcasts (announcements and product news). */
export const broadcastKeys = {
  all: ["admin", "broadcasts"] as const,
  list: ["admin", "broadcasts", "list"] as const,
  one: (id: string) => ["admin", "broadcasts", id] as const,
  recipients: (id: string, q: BroadcastRecipientsQuery) =>
    ["admin", "broadcasts", id, "recipients", q] as const,
  audience: (q: BroadcastAudienceCountQuery) =>
    ["admin", "broadcasts", "audience", q] as const,
  preview: (body: SaveBroadcastInput) =>
    ["admin", "broadcasts", "preview", body] as const,
}

const path = (id: string) => ({ params: { path: { id } } })

export function useBroadcasts() {
  return useQuery({
    queryKey: broadcastKeys.list,
    queryFn: () => unwrap(api.GET("/v1/admin/broadcasts")),
    // Sending ones update their counts.
    refetchInterval: (q) =>
      q.state.data?.items.some((b) => b.status === "sending") ? 5_000 : false,
  })
}

export function useBroadcast(id: string | undefined) {
  return useQuery({
    queryKey: broadcastKeys.one(id ?? "new"),
    queryFn: () => unwrap(api.GET("/v1/admin/broadcasts/{id}", path(id!))),
    enabled: !!id,
    refetchInterval: (q) =>
      q.state.data?.status === "sending" ? 3_000 : false,
  })
}

export function useBroadcastRecipients(
  id: string,
  q: BroadcastRecipientsQuery,
  live: boolean
) {
  return useQuery({
    queryKey: broadcastKeys.recipients(id, q),
    queryFn: () =>
      unwrap(
        api.GET("/v1/admin/broadcasts/{id}/recipients", {
          params: { path: { id }, query: q as never },
        })
      ),
    placeholderData: keepPreviousData,
    refetchInterval: live ? 3_000 : false,
  })
}

/** How many people an audience reaches (null while the input is invalid). */
export function useAudienceCount(q: BroadcastAudienceCountQuery | null) {
  return useQuery({
    queryKey: broadcastKeys.audience(q ?? ({} as never)),
    queryFn: () =>
      unwrap(api.POST("/v1/admin/broadcasts/audience", { body: q as never })),
    enabled: !!q,
    placeholderData: keepPreviousData,
    retry: false,
  })
}

/** The email as recipients see it (null while there's nothing to show). */
export function useBroadcastPreview(body: SaveBroadcastInput | null) {
  return useQuery({
    queryKey: broadcastKeys.preview(body ?? ({} as never)),
    queryFn: () =>
      unwrap(api.POST("/v1/admin/broadcasts/preview", { body: body as never })),
    enabled: !!body,
    placeholderData: keepPreviousData,
    retry: false,
  })
}

function useBroadcastMutation<A, R>(fn: (a: A) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => qc.invalidateQueries({ queryKey: broadcastKeys.all }),
  })
}

export function useSaveBroadcast() {
  return useBroadcastMutation(
    ({ id, body }: { id?: string; body: SaveBroadcastInput }) =>
      id
        ? unwrap(
            api.PUT("/v1/admin/broadcasts/{id}", {
              ...path(id),
              body: body as never,
            })
          )
        : unwrap(api.POST("/v1/admin/broadcasts", { body: body as never }))
  )
}

export function useDeleteBroadcast() {
  return useBroadcastMutation((id: string) =>
    unwrap(api.DELETE("/v1/admin/broadcasts/{id}", path(id)))
  )
}

export function useTestBroadcast() {
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(api.POST("/v1/admin/broadcasts/{id}/test", path(id))),
  })
}

export function useSendBroadcast() {
  return useBroadcastMutation(
    ({ id, body }: { id: string; body: SendBroadcastInput }) =>
      unwrap(
        api.POST("/v1/admin/broadcasts/{id}/send", {
          ...path(id),
          body: body as never,
        })
      )
  )
}

export function useCancelBroadcast() {
  return useBroadcastMutation((id: string) =>
    unwrap(api.POST("/v1/admin/broadcasts/{id}/cancel", path(id)))
  )
}

export function useRetryBroadcast() {
  return useBroadcastMutation((id: string) =>
    unwrap(api.POST("/v1/admin/broadcasts/{id}/retry-failed", path(id)))
  )
}
