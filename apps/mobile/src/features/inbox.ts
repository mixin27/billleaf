import type { InboxNotification, UnreadCount } from "@workspace/contracts"
import {
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { router } from "expo-router"
import { Alert } from "react-native"

import { useWorkspaces } from "@/features/workspaces"
import { api, errorMessage, unwrap } from "@/lib/api"
import { inboxPath } from "@/lib/inbox"
import { useOpenStore } from "@/stores/open-store"
import { useWorkspaceStore } from "@/stores/workspace-store"

/** Your inbox: yours across every workspace (ADR-0031). */
export const inboxKeys = {
  all: ["inbox"] as const,
  unread: ["inbox", "unread"] as const,
  list: ["inbox", "list"] as const,
}

/** The bell's badge. The live stream keeps it current; this is the fallback. */
export function useUnreadCount() {
  return useQuery({
    queryKey: inboxKeys.unread,
    queryFn: () => unwrap(api.GET("/v1/me/notifications/unread-count")),
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  })
}

export function useInbox() {
  return useInfiniteQuery({
    queryKey: inboxKeys.list,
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
  })
}

/** A new unread count (live event, or after marking read). */
export function applyUnread(qc: QueryClient, unread: number) {
  qc.setQueryData<UnreadCount>(inboxKeys.unread, { unread })
  void qc.invalidateQueries({ queryKey: inboxKeys.list })
}

/** Marks one read; quietly (a tapped push), so errors are only skipped. */
export async function markRead(qc: QueryClient, id: string) {
  try {
    const res = await unwrap(
      api.POST("/v1/me/notifications/{id}/read", { params: { path: { id } } })
    )
    applyUnread(qc, res.unread)
  } catch {
    // Read state is a nicety; the inbox catches up on its next load.
  }
}

export function useMarkAllRead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => unwrap(api.POST("/v1/me/notifications/read-all")),
    onSuccess: (res) => applyUnread(qc, res.unread),
    onError: (e) => Alert.alert("Couldn't mark them read", errorMessage(e)),
  })
}

/**
 * Opens what an inbox item is about, like tapping its push: marks it
 * read, switches to its workspace when it's another one, then opens the
 * screen. Items from Billleaf itself (no workspace) open in place.
 */
export function useOpenNotification() {
  const qc = useQueryClient()
  const workspaces = useWorkspaces()
  return (n: InboxNotification) => {
    if (!n.readAt) void markRead(qc, n.id)
    const path = inboxPath(n)
    if (!path) return
    // Billleaf's own: Home, or this screen (already open).
    if (!n.workspace)
      return path === "/notifications"
        ? undefined
        : void router.navigate(path as never)
    const target = workspaces.data?.find((w) => w.id === n.workspace!.id)
    if (!target)
      return Alert.alert(
        "Not in that workspace",
        `You're no longer a member of ${n.workspace.name}.`
      )
    const store = useWorkspaceStore.getState()
    if (store.workspace?.id !== target.id) store.setWorkspace(target)
    useOpenStore.getState().open(target.id, path)
  }
}
