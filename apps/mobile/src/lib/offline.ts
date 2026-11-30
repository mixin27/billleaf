import {
  type Mutation,
  type MutationKey,
  onlineManager,
  type QueryClient,
  useMutationState,
} from "@tanstack/react-query"

import { ApiError, apiHeaders, errorKind } from "./api"
import { API_URL } from "./config"
import { requestTimeout } from "./retry"

/**
 * The offline queue shared by cashbook entries and time (ADR-0020). Each
 * change made offline waits in TanStack Query's mutation cache, saved to
 * disk with the cached data, and is sent in order when the phone is back
 * online. Features register how to send their changes
 * (`setMutationDefaults`) under one of these key roots.
 */
export const OFFLINE_ROOTS = ["cashbook-entry", "time-entry"] as const
export type OfflineRoot = (typeof OFFLINE_ROOTS)[number]

/** Every queued change carries the workspace and the record's id. */
export type QueuedBase = { ws: string; id: string }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyMutation = Mutation<any, any, any, any>

const rootOf = (m: AnyMutation) => m.options.mutationKey?.[0]

const isQueued = (m: AnyMutation, root?: OfflineRoot) =>
  m.state.status === "pending" &&
  (root
    ? rootOf(m) === root
    : (OFFLINE_ROOTS as readonly unknown[]).includes(rootOf(m)))

const idOf = (m: AnyMutation) =>
  (m.state.variables as QueuedBase | undefined)?.id

/**
 * A request to the workspace the change was made in (the app may have
 * switched since), which the typed client can't do: it always sends the
 * active workspace.
 */
export async function send(
  ws: string,
  method: "POST" | "PATCH" | "DELETE",
  path: string,
  body?: unknown
): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), requestTimeout(method))
  try {
    const headers: Record<string, string> = {
      ...(await apiHeaders()),
      "x-workspace-id": ws,
    }
    if (body !== undefined) headers["content-type"] = "application/json"
    const res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    })
    const json: unknown = await res.json().catch(() => undefined)
    if (!res.ok) throw new ApiError(res.status, json as never)
    return json
  } finally {
    clearTimeout(timer)
  }
}

/** A dropped connection: the change can wait in the queue instead. */
export function connectionLost(e: unknown) {
  const k = errorKind(e)
  return k === "offline" || k === "unreachable" || k === "timeout"
}

/** Shared settings for a queued change's mutation defaults. */
export const queuedDefaults = {
  // Wait while the phone says it's offline; don't even try.
  networkMode: "online" as const,
  // Billleaf can't be reached (the phone says it's online, or the
  // connection drops mid-send): keep trying, every 30 s at most, rather
  // than drop the change. The API makes a repeat harmless. Anything else
  // (refused, invalid) fails at once and says why.
  retry: (_count: number, e: unknown) => connectionLost(e),
  retryDelay: (count: number) => Math.min(30_000, 1000 * 2 ** count),
}

/** Put a change in the queue (sent now when online). */
export function queueMutation<V extends QueuedBase>(
  qc: QueryClient,
  mutationKey: MutationKey,
  vars: V
) {
  void qc
    .getMutationCache()
    .build(qc, { mutationKey })
    .execute(vars)
    .catch(() => {
      // Reported by the feature's onError.
    })
}

/** This record has changes that haven't reached the server yet. */
export function hasQueued(qc: QueryClient, root: OfflineRoot, id: string) {
  return qc
    .getMutationCache()
    .getAll()
    .some((m) => isQueued(m, root) && idOf(m) === id)
}

/**
 * Queued changes still running besides the one calling (refetch only
 * after the last one, so a refetch can't hide what's still waiting).
 */
export const othersQueued = (qc: QueryClient, root: OfflineRoot) =>
  qc.isMutating({ mutationKey: [root] }) > 1

/** Whether to queue a change rather than send it now. */
export function shouldQueue(
  qc: QueryClient,
  root: OfflineRoot,
  ids: string[] = []
) {
  return !onlineManager.isOnline() || ids.some((id) => hasQueued(qc, root, id))
}

/** Ids of records with changes still waiting to sync. */
export function useQueuedIds(root: OfflineRoot): Set<string> {
  const ids = useMutationState({
    filters: { mutationKey: [root], status: "pending" },
    select: (m) => (m.state.variables as QueuedBase | undefined)?.id,
  })
  return new Set(ids.filter((x): x is string => Boolean(x)))
}

/** How many changes (entries and time) are waiting to sync. */
export function useQueuedCount(): number {
  return useMutationState({
    filters: { status: "pending", predicate: (m) => isQueued(m) },
  }).length
}

/**
 * Save queued changes with the cached data: those waiting for a
 * connection and those that were being sent when the app closed.
 */
export const shouldPersistMutation = (m: AnyMutation) => isQueued(m)

/**
 * After the saved data is restored: send what's waiting. Changes that were
 * mid-send when the app closed are sent again (the API ignores repeats).
 */
export function resumeQueued(qc: QueryClient) {
  void qc.resumePausedMutations()
  for (const m of qc.getMutationCache().getAll())
    if (isQueued(m) && !m.state.isPaused) void m.continue().catch(() => {})
}
