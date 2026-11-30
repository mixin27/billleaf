import type { QueryClient } from "@tanstack/react-query"
import {
  type CreateTimeEntryInput,
  formatDuration,
  type ListTimeEntriesQuery,
  type StartTimerInput,
  type TimeEntry,
  type TimeEntryList,
  type UpdateRunningInput,
  type UpdateTimeEntryInput,
} from "@workspace/contracts"
import { uuidv7 } from "uuidv7"

import { ApiError } from "@/lib/api"
import { nowIn } from "@/lib/cashbook"
import {
  hasQueued,
  type OfflineRoot,
  othersQueued,
  type QueuedBase,
  queuedDefaults,
  queueMutation,
  registerOfflineDescriber,
  send,
  shouldQueue,
} from "@/lib/offline"
import { dropEntry, putEntry, stopped } from "@/lib/time-optimistic"

/**
 * Time tracked without a connection (ADR-0020, phase O2): start and stop
 * the timer, edit the running one, log, edit and delete entries. Each
 * change waits in the offline queue (lib/offline.ts) and is sent in order
 * when the phone is back online; the screen shows it at once. The API
 * makes sending one twice harmless: ids are made here, the timer keeps
 * the device's start and stop times, and edits say which copy they were
 * made from.
 */

const ROOT = "time-entry" satisfies OfflineRoot
const KEYS = {
  start: [ROOT, "start"],
  stop: [ROOT, "stop"],
  running: [ROOT, "running"],
  create: [ROOT, "create"],
  update: [ROOT, "update"],
  remove: [ROOT, "remove"],
} as const
type Kind = keyof typeof KEYS

/** One queue for every time change, so they reach the API in order. */
const SCOPE = { id: "time-entries" }

type Vars = {
  start: QueuedBase & { body: StartTimerInput & { startedAt: string } }
  stop: QueuedBase & { endedAt: string }
  running: QueuedBase & { body: UpdateRunningInput }
  create: QueuedBase & { body: CreateTimeEntryInput }
  update: QueuedBase & {
    body: UpdateTimeEntryInput
    expectedUpdatedAt?: string
  }
  remove: QueuedBase & { expectedUpdatedAt?: string }
}

const expected = (at?: string) =>
  at ? `?expectedUpdatedAt=${encodeURIComponent(at)}` : ""

/** Already handled by the time this copy arrived: nothing to do. */
const ignore =
  (codes: string[], statuses: number[] = []) =>
  (e: unknown) => {
    if (
      e instanceof ApiError &&
      (codes.includes(e.code ?? "") || statuses.includes(e.status))
    )
      return null
    throw e
  }

const run: { [K in Kind]: (v: Vars[K]) => Promise<unknown> } = {
  start: (v) =>
    send(v.ws, "POST", "/v1/time-entries/start", { ...v.body, id: v.id }),
  // The timer's start never synced (it failed): nothing to stop.
  stop: (v) =>
    send(v.ws, "POST", "/v1/time-entries/stop", {
      id: v.id,
      endedAt: v.endedAt,
    }).catch(ignore(["no_timer"])),
  running: (v) =>
    send(v.ws, "PATCH", "/v1/time-entries/running", v.body).catch(
      ignore(["no_timer"])
    ),
  create: (v) =>
    send(v.ws, "POST", "/v1/time-entries", { ...v.body, id: v.id }),
  update: (v) =>
    send(v.ws, "PATCH", `/v1/time-entries/${v.id}`, {
      ...v.body,
      ...(v.expectedUpdatedAt
        ? { expectedUpdatedAt: v.expectedUpdatedAt }
        : {}),
    }),
  remove: (v) =>
    send(
      v.ws,
      "DELETE",
      `/v1/time-entries/${v.id}${expected(v.expectedUpdatedAt)}`
    ),
}

/** Why a queued time change couldn't be saved, in words. */
function syncErrorMessage(kind: Kind, e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === "timer_started_elsewhere")
      return "A timer you started offline wasn't saved: a newer one is running from another device."
    if (e.code === "time_entry_changed")
      return "Time was changed on another device, so your offline change wasn't saved. The other version was kept."
    if (e.code === "time_entry_invoiced")
      return "Time you changed offline is on an invoice now, so it can't change."
    if (e.status === 404)
      return "Time you changed offline was deleted on another device."
    if (e.status === 403)
      return "You can no longer track time in this workspace."
    if (e.status === 400 || e.status === 422)
      return `Time you saved offline couldn't be synced: ${e.message}`
  }
  return `Time you saved offline couldn't be synced (${kind}): ${e instanceof Error ? e.message : "unknown error"}`
}

const runningKey = (ws: string) => ["time", ws, "running"] as const
const listsKey = (ws: string) => ["time", ws, "list"] as const

/**
 * Teach the query client how to send queued time changes, including ones
 * restored from disk after a restart. Call once, before the cache is
 * restored.
 */
/** A queued time change in words, for the Offline changes screen. */
function describe(qc: QueryClient, kind: string, vars: unknown) {
  const v = vars as Partial<Vars["create"]> & {
    body?: { description?: string | null; durationMinutes?: number }
    endedAt?: string
  }
  const saved = v.ws && v.id ? cachedEntry(qc, v.ws, v.id) : undefined
  const what = v.body?.description ?? saved?.description ?? "No description"
  const span = (() => {
    if (kind !== "create") return null
    const b = v.body as CreateTimeEntryInput | undefined
    if (b?.durationMinutes) return formatDuration(b.durationMinutes * 60)
    if (b?.startedAt && b.endedAt)
      return formatDuration(
        Math.round((Date.parse(b.endedAt) - Date.parse(b.startedAt)) / 1000)
      )
    return null
  })()
  const title = {
    start: "Start timer",
    stop: "Stop timer",
    running: "Change the running timer",
    create: span ? `Log ${span}` : "Log time",
    update: "Change time",
    remove: "Delete time",
  }[kind as Kind]
  return { title: title ?? "A time change", detail: what }
}

export function registerTimeOffline(
  qc: QueryClient,
  opts: { onSyncError: (message: string) => void }
) {
  registerOfflineDescriber(ROOT, {
    describe,
    why: (kind, e) => syncErrorMessage(kind as Kind, e),
  })
  for (const kind of Object.keys(KEYS) as Kind[]) {
    qc.setMutationDefaults(KEYS[kind], {
      mutationFn: (v) => run[kind](v as never),
      ...queuedDefaults,
      scope: SCOPE,
      onError: (e) => opts.onSyncError(syncErrorMessage(kind, e)),
      // Keep the server's copy (its real `updatedAt`) for later edits.
      onSuccess: (saved, v) => {
        const { ws } = v as unknown as QueuedBase
        if (saved && typeof saved === "object" && "id" in saved)
          patchLists(qc, ws, (l, q) => putEntry(l, q, saved as TimeEntry))
      },
      // The server's numbers replace the ones worked out here, once the
      // last queued change is through.
      onSettled: (_d, _e, v) => {
        if (othersQueued(qc, ROOT)) return
        const { ws } = v as unknown as QueuedBase
        void qc.invalidateQueries({ queryKey: ["time", ws] })
        void qc.invalidateQueries({ queryKey: ["dashboard", ws] })
      },
    })
  }
}

// ── What the screen shows at once ─────────────────────────────────────────

function patchLists(
  qc: QueryClient,
  ws: string,
  fn: (list: TimeEntryList, q: ListTimeEntriesQuery) => TimeEntryList
) {
  for (const [key, list] of qc.getQueriesData<TimeEntryList>({
    queryKey: listsKey(ws),
  })) {
    const q = key[3] as ListTimeEntriesQuery | undefined
    if (list && q) qc.setQueryData(key, fn(list, q))
  }
}

/** Every cached entry of yours (lists and the running timer). */
function cachedEntries(qc: QueryClient, ws: string): TimeEntry[] {
  const lists = qc
    .getQueriesData<TimeEntryList>({ queryKey: listsKey(ws) })
    .flatMap(([, l]) => l?.items ?? [])
  const running = qc.getQueryData<TimeEntry | null>(runningKey(ws))
  return running ? [running, ...lists] : lists
}

/** An entry from the cached lists (the edit sheet opens from one). */
export function cachedEntry(
  qc: QueryClient,
  ws: string,
  id: string
): TimeEntry | undefined {
  return cachedEntries(qc, ws).find((e) => e.id === id)
}

/** Project, client and task names for ids, from what's cached. */
function namesFor(
  qc: QueryClient,
  ws: string,
  projectId: string | null | undefined,
  taskId: string | null | undefined
) {
  const entries = cachedEntries(qc, ws)
  const byProject = projectId
    ? entries.find((e) => e.projectId === projectId)
    : undefined
  const byTask = taskId ? entries.find((e) => e.taskId === taskId) : undefined
  let projectName = byProject?.projectName ?? null
  let clientName = byProject?.clientName ?? null
  if (projectId && !projectName) {
    for (const [, items] of qc.getQueriesData<
      { id: string; name: string; clientName?: string | null }[]
    >({ queryKey: ["projects", ws, "active"] })) {
      const p = items?.find((x) => x.id === projectId)
      if (p) {
        projectName = p.name
        clientName = p.clientName ?? null
        break
      }
    }
  }
  return {
    projectId: projectId ?? null,
    projectName,
    clientName,
    taskId: taskId ?? null,
    taskTitle: byTask?.taskTitle ?? null,
  }
}

/** Your member id and name, from any entry of yours that's cached. */
function me(qc: QueryClient, ws: string) {
  const mine = cachedEntries(qc, ws).find((e) => e.isMine)
  return {
    memberId: mine?.memberId ?? null,
    memberName: mine?.memberName ?? "",
  }
}

function blank(
  qc: QueryClient,
  ws: string,
  id: string,
  over: Partial<TimeEntry>
): TimeEntry {
  const now = new Date().toISOString()
  return {
    id,
    ...namesFor(qc, ws, null, null),
    ...me(qc, ws),
    description: null,
    entryDate: now.slice(0, 10),
    startedAt: now,
    endedAt: null,
    durationSeconds: null,
    hasTimes: true,
    billable: true,
    tags: [],
    invoiceId: null,
    invoiceNumber: null,
    isRunning: false,
    isMine: true,
    approvalLocked: false,
    periodLocked: false,
    updatedAt: now,
    ...over,
  }
}

const tzOf = (qc: QueryClient, ws: string) =>
  qc.getQueryData<{ timezone?: string }>(["workspace", ws, "profile"])?.timezone

// ── Queue a change (the screen shows it at once) ──────────────────────────

/**
 * Start a timer (stopping the running one at the same moment), without
 * waiting for the server. Returns the new running entry.
 */
export function queueStart(
  qc: QueryClient,
  ws: string,
  body: StartTimerInput,
  opts: { id?: string; at?: Date; names?: Partial<TimeEntry> } = {}
): TimeEntry {
  const id = opts.id ?? uuidv7()
  const at = opts.at ?? new Date()
  const prev = qc.getQueryData<TimeEntry | null>(runningKey(ws))
  if (prev) patchLists(qc, ws, (l, q) => putEntry(l, q, stopped(prev, at)))
  const entry = blank(qc, ws, id, {
    ...namesFor(qc, ws, body.projectId, body.taskId),
    ...opts.names,
    description: body.description ?? null,
    entryDate: nowIn(tzOf(qc, ws), at).date,
    startedAt: at.toISOString(),
    billable: body.billable ?? true,
    isRunning: true,
  })
  qc.setQueryData(runningKey(ws), entry)
  patchLists(qc, ws, (l, q) => putEntry(l, q, entry))
  queueMutation(qc, KEYS.start, {
    ws,
    id,
    body: { ...body, startedAt: at.toISOString() },
  } satisfies Vars["start"])
  return entry
}

/** Stop the running timer without waiting. Returns the stopped entry. */
export function queueStop(
  qc: QueryClient,
  ws: string,
  running: TimeEntry,
  at = new Date()
): TimeEntry {
  const done = stopped(running, at)
  qc.setQueryData(runningKey(ws), null)
  patchLists(qc, ws, (l, q) => putEntry(l, q, done))
  queueMutation(qc, KEYS.stop, {
    ws,
    id: running.id,
    endedAt: at.toISOString(),
  } satisfies Vars["stop"])
  return done
}

/** Change the running timer without waiting. */
export function queueUpdateRunning(
  qc: QueryClient,
  ws: string,
  running: TimeEntry,
  body: UpdateRunningInput
): TimeEntry {
  const next: TimeEntry = {
    ...running,
    ...("projectId" in body || "taskId" in body
      ? namesFor(
          qc,
          ws,
          "projectId" in body ? body.projectId : running.projectId,
          "taskId" in body ? body.taskId : running.taskId
        )
      : {}),
    ...(body.description !== undefined
      ? { description: body.description ?? null }
      : {}),
    ...(body.billable !== undefined ? { billable: body.billable } : {}),
    ...(body.startedAt
      ? {
          startedAt: body.startedAt,
          entryDate: nowIn(tzOf(qc, ws), new Date(body.startedAt)).date,
        }
      : {}),
  }
  qc.setQueryData(runningKey(ws), next)
  patchLists(qc, ws, (l, q) => putEntry(l, q, next))
  queueMutation(qc, KEYS.running, {
    ws,
    id: running.id,
    body,
  } satisfies Vars["running"])
  return next
}

/** Times and duration from a log or edit's fields. */
function span(
  qc: QueryClient,
  ws: string,
  f: {
    startedAt?: string
    endedAt?: string
    entryDate?: string
    durationMinutes?: number
  },
  base?: TimeEntry
): Partial<TimeEntry> {
  if (f.startedAt && f.endedAt) {
    const s = Date.parse(f.startedAt)
    const e = Date.parse(f.endedAt)
    return {
      startedAt: f.startedAt,
      endedAt: f.endedAt,
      entryDate: nowIn(tzOf(qc, ws), new Date(s)).date,
      durationSeconds: Math.max(1, Math.round((e - s) / 1000)),
      hasTimes: true,
    }
  }
  const date = f.entryDate ?? base?.entryDate
  const minutes =
    f.durationMinutes ?? Math.round((base?.durationSeconds ?? 0) / 60)
  if (!date || !minutes) return {}
  const start = `${date}T00:00:00.000Z`
  return {
    entryDate: date,
    startedAt: start,
    endedAt: new Date(Date.parse(start) + minutes * 60_000).toISOString(),
    durationSeconds: minutes * 60,
    hasTimes: false,
  }
}

/** Log time without waiting. Returns the entry. */
export function queueCreate(
  qc: QueryClient,
  ws: string,
  body: CreateTimeEntryInput,
  id = uuidv7()
): TimeEntry {
  const entry = blank(qc, ws, id, {
    ...namesFor(qc, ws, body.projectId, body.taskId),
    description: body.description ?? null,
    billable: body.billable ?? true,
    ...span(qc, ws, body),
  })
  patchLists(qc, ws, (l, q) => putEntry(l, q, entry))
  queueMutation(qc, KEYS.create, {
    ws,
    id,
    body,
  } satisfies Vars["create"])
  return entry
}

/** Change an entry without waiting. Returns it as changed. */
export function queueUpdate(
  qc: QueryClient,
  ws: string,
  current: TimeEntry,
  body: UpdateTimeEntryInput,
  opts: { checkConflict?: boolean } = {}
): TimeEntry {
  const next: TimeEntry = {
    ...current,
    ...("projectId" in body || "taskId" in body
      ? namesFor(
          qc,
          ws,
          "projectId" in body ? body.projectId : current.projectId,
          "taskId" in body ? body.taskId : current.taskId
        )
      : {}),
    ...(body.description !== undefined
      ? { description: body.description ?? null }
      : {}),
    ...(body.billable !== undefined ? { billable: body.billable } : {}),
    ...span(qc, ws, body, current),
  }
  patchLists(qc, ws, (l, q) => putEntry(l, q, next))
  queueMutation(qc, KEYS.update, {
    ws,
    id: current.id,
    body,
    // Made from the server's copy: refuse it if that changed meanwhile (not
    // after a send whose answer was lost, nor over changes still queued).
    expectedUpdatedAt:
      opts.checkConflict === false || hasQueued(qc, ROOT, current.id)
        ? undefined
        : current.updatedAt,
  } satisfies Vars["update"])
  return next
}

/** Delete an entry without waiting. */
export function queueRemove(qc: QueryClient, ws: string, entry: TimeEntry) {
  patchLists(qc, ws, (l) => dropEntry(l, entry.id))
  queueMutation(qc, KEYS.remove, {
    ws,
    id: entry.id,
    expectedUpdatedAt: hasQueued(qc, ROOT, entry.id)
      ? undefined
      : entry.updatedAt,
  } satisfies Vars["remove"])
}

/**
 * Queue rather than send now: offline, or any time change is still
 * waiting (so changes reach the API in the order they were made: a start
 * sent ahead of an older queued one would be refused).
 */
export const shouldQueueTime = (qc: QueryClient, ids: string[] = []) =>
  shouldQueue(qc, ROOT, ids) || qc.isMutating({ mutationKey: [ROOT] }) > 0

/** Keep the server's copy of a saved entry in the cached lists. */
export function rememberSaved(qc: QueryClient, ws: string, saved: TimeEntry) {
  patchLists(qc, ws, (l, q) => putEntry(l, q, saved))
}

export { ROOT as TIME_OFFLINE_ROOT }
