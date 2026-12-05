"use client"

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import type { UnreadCount } from "@workspace/contracts"

import { api, unwrap } from "@/lib/api"

/** Your inbox: yours across every workspace (ADR-0031). */
export const notificationKeys = {
  all: ["notifications"] as const,
  unread: ["notifications", "unread"] as const,
  list: ["notifications", "list"] as const,
}

/** The badge. Live updates keep it current; this is the fallback. */
export function useUnreadCount() {
  return useQuery({
    queryKey: notificationKeys.unread,
    queryFn: () => unwrap(api.GET("/v1/me/notifications/unread-count")),
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  })
}

export function useInbox(enabled: boolean) {
  return useInfiniteQuery({
    queryKey: notificationKeys.list,
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/me/notifications", {
          params: {
            query: { limit: 20, ...(pageParam ? { cursor: pageParam } : {}) },
          },
        })
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled,
  })
}

function useOnRead() {
  const qc = useQueryClient()
  return (data: UnreadCount) => {
    qc.setQueryData(notificationKeys.unread, data)
    return qc.invalidateQueries({ queryKey: notificationKeys.list })
  }
}

export function useMarkRead() {
  const onRead = useOnRead()
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(
        api.POST("/v1/me/notifications/{id}/read", {
          params: { path: { id } },
        })
      ),
    onSuccess: onRead,
  })
}

export function useMarkAllRead() {
  const onRead = useOnRead()
  return useMutation({
    mutationFn: () => unwrap(api.POST("/v1/me/notifications/read-all")),
    onSuccess: onRead,
  })
}
