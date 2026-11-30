import {
  type Mutation,
  type MutationKey,
  onlineManager,
  type QueryClient,
  useMutationState,
} from "@tanstack/react-query"

import * as React from "react"

import { ApiError, apiHeaders, errorKind } from "./api"
import { API_URL } from "./config"
import { markSynced, useLastSyncedAt } from "./last-synced"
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

const isOffline = (m: AnyMutation, root?: OfflineRoot) =>
  root
    ? rootOf(m) === root
    : (OFFLINE_ROOTS as readonly unknown[]).includes(rootOf(m))

const isQueued = (m: AnyMutation, root?: OfflineRoot) =>
  m.state.status === "pending" && isOffline(m, root)

/** A queued change the server refused: kept until retried or discarded. */
const isFailed = (m: AnyMutation) => m.state.status === "error" && isOffline(m)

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
    markSynced()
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
 * connection, those that were being sent when the app closed, and those
 * the server refused (until they're retried or discarded).
 */
export const shouldPersistMutation = (m: AnyMutation) =>
  isQueued(m) || isFailed(m)

/**
 * After the saved data is restored: send what's waiting. Changes that were
 * mid-send when the app closed are sent again (the API ignores repeats).
 */
export function resumeQueued(qc: QueryClient) {
  void qc.resumePausedMutations()
  for (const m of qc.getMutationCache().getAll())
    if (isQueued(m) && !m.state.isPaused) void m.continue().catch(() => {})
}

// ── The changes screen (Offline changes) ──────────────────────────────────

/** A saved error comes back as plain data after a restart: rebuild it. */
export function revive(e: unknown): unknown {
  if (e instanceof Error || !e || typeof e !== "object") return e
  const o = e as { status?: number; problem?: object }
  return typeof o.status === "number"
    ? new ApiError(o.status, o.problem as never)
    : e
}

export type ChangeText = { title: string; detail?: string }

type Describer = {
  /** What the change is, in words ("Add cash out of 25.00"). */
  describe: (qc: QueryClient, kind: string, vars: unknown) => ChangeText
  /** Why it couldn't be saved. */
  why: (kind: string, error: unknown) => string
}

const describers = new Map<OfflineRoot, Describer>()

/** How a feature's queued changes read on the Offline changes screen. */
export function registerOfflineDescriber(root: OfflineRoot, d: Describer) {
  describers.set(root, d)
}

export type OfflineChange = {
  mutationId: number
  status: "waiting" | "failed"
  title: string
  detail?: string
  /** Why it failed (failed only). */
  error?: string
  /**
   * Refused because it was changed on another device since: the choice is
   * theirs (discard) or mine (send again without the check).
   */
  conflict?: boolean
  /** When it was made. */
  at: number
}

function toChange(qc: QueryClient, m: AnyMutation): OfflineChange {
  const root = rootOf(m) as OfflineRoot
  const kind = String(m.options.mutationKey?.[1] ?? "")
  const d = describers.get(root)
  const text = d?.describe(qc, kind, m.state.variables) ?? {
    title: "A change",
  }
  const failed = m.state.status === "error"
  const error = failed ? revive(m.state.error) : undefined
  const conflict =
    error instanceof ApiError &&
    error.status === 409 &&
    /_changed$/.test(error.code ?? "")
  return {
    mutationId: m.mutationId,
    status: failed ? "failed" : "waiting",
    ...text,
    ...(failed
      ? { error: d?.why(kind, error) ?? "It couldn't be saved.", conflict }
      : {}),
    at: m.state.submittedAt,
  }
}

/** Every change waiting to sync or refused, oldest first. */
export function useOfflineChanges(qc: QueryClient): OfflineChange[] {
  return useMutationState({
    filters: { predicate: (m) => isQueued(m) || isFailed(m) },
    select: (m) => toChange(qc, m),
  }).sort((a, b) => a.at - b.at)
}

/** How many queued changes the server refused. */
export function useFailedCount(): number {
  return useMutationState({ filters: { predicate: (m) => isFailed(m) } }).length
}

const find = (qc: QueryClient, mutationId: number) =>
  qc
    .getMutationCache()
    .getAll()
    .find((m) => m.mutationId === mutationId)

/**
 * Send a refused change again. `overwrite`: it was changed on another
 * device since; send it without that check, so this version wins.
 */
export function retryChange(
  qc: QueryClient,
  mutationId: number,
  opts: { overwrite?: boolean } = {}
) {
  const m = find(qc, mutationId)
  if (!m?.options.mutationKey) return
  const vars = m.state.variables as QueuedBase & {
    expectedUpdatedAt?: string
  }
  const { expectedUpdatedAt: _checked, ...unchecked } = vars
  qc.getMutationCache().remove(m)
  queueMutation(qc, m.options.mutationKey, opts.overwrite ? unchecked : vars)
}

/** Forget a refused change; screens refresh to what's saved. */
export function discardChange(qc: QueryClient, mutationId: number) {
  const m = find(qc, mutationId)
  if (!m) return
  qc.getMutationCache().remove(m)
  void qc.invalidateQueries()
}

/**
 * When the app last heard from Billleaf (lib/last-synced.ts). Changes
 * shown at once while offline don't count. Starts from the newest cached
 * data after a restart.
 */
export function useLastSynced(qc: QueryClient): number | null {
  const at = useLastSyncedAt()
  const [restored] = React.useState(() => {
    let last = 0
    for (const q of qc.getQueryCache().getAll())
      if (q.state.dataUpdatedAt > last) last = q.state.dataUpdatedAt
    return last || null
  })
  return at ?? restored
}

/** "just now", "5 min ago", "3 h ago", "2 days ago". */
export function sinceLabel(at: number, now = Date.now()): string {
  const s = Math.max(0, (now - at) / 1000)
  if (s < 60) return "just now"
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`
  const d = Math.floor(s / 86_400)
  return `${d} ${d === 1 ? "day" : "days"} ago`
}
