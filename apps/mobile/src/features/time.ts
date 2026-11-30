import {
  onlineManager,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import {
  addDays,
  type CreateTimeEntryInput,
  type ListTimeEntriesQuery,
  type StartTimerInput,
  type TimeEntry,
  type TimeEntryList,
  type TimeFavorite,
  type UpdateRunningInput,
  type UpdateTimeEntryInput,
  weekStart as weekStartOf,
} from "@workspace/contracts"
import * as React from "react"
import { uuidv7 } from "uuidv7"

import { api, unwrap } from "@/lib/api"
import { nowIn } from "@/lib/cashbook"
import { canTrackTime as canTrackTimeFor } from "@/lib/nav"
import { connectionLost } from "@/lib/offline"
import { useWorkspaceStore } from "@/stores/workspace-store"

import { useMe } from "./me"

import {
  cachedEntry,
  queueCreate,
  queueRemove,
  queueStart,
  queueStop,
  queueUpdate,
  queueUpdateRunning,
  rememberSaved,
  shouldQueueTime,
  TIME_OFFLINE_ROOT,
} from "./time-offline"

/** Same key shape as the web (`apps/web/features/time/api/queries.ts`). */
export const timeKeys = {
  all: (ws: string | undefined) => ["time", ws] as const,
  running: (ws: string | undefined) => ["time", ws, "running"] as const,
  list: (ws: string | undefined, q: ListTimeEntriesQuery) =>
    ["time", ws, "list", q] as const,
  suggestions: (ws: string | undefined, q: string) =>
    ["time", ws, "suggestions", q] as const,
  favorites: (ws: string | undefined) => ["time", ws, "favorites"] as const,
}

const useWs = () => useWorkspaceStore((s) => s.workspace?.id)

export function useRunningTimer(enabled = true) {
  const ws = useWs()
  return useQuery({
    queryKey: timeKeys.running(ws),
    queryFn: async () =>
      (await unwrap(api.GET("/v1/time-entries/running"))).entry,
    enabled: Boolean(ws) && enabled,
    refetchOnWindowFocus: true,
  })
}

export function useTimeEntries(q: ListTimeEntriesQuery, enabled = true) {
  const ws = useWs()
  return useQuery({
    queryKey: timeKeys.list(ws, q),
    queryFn: () =>
      unwrap(api.GET("/v1/time-entries", { params: { query: q } })),
    enabled: Boolean(ws) && enabled,
    placeholderData: (prev) => prev,
  })
}

/** Recent description + project combos. */
export function useTimeSuggestions(q: string, enabled = true) {
  const ws = useWs()
  return useQuery({
    queryKey: timeKeys.suggestions(ws, q),
    queryFn: async () =>
      (
        await unwrap(
          api.GET("/v1/time-entries/suggestions", {
            params: { query: q ? { q } : {} },
          })
        )
      ).items,
    enabled: Boolean(ws) && enabled,
    placeholderData: (prev) => prev,
    staleTime: 30_000,
  })
}

/** Active projects to track against (first page, by name). */
export function useActiveProjects(q: string, enabled = true) {
  const ws = useWs()
  return useQuery({
    queryKey: ["projects", ws, "active", q],
    queryFn: async () =>
      (
        await unwrap(
          api.GET("/v1/projects", {
            params: {
              query: {
                status: "active",
                sort: "name:asc",
                pageSize: 50,
                ...(q ? { q } : {}),
              },
            },
          })
        )
      ).items,
    enabled: Boolean(ws) && enabled,
    placeholderData: (prev) => prev,
    staleTime: 60_000,
  })
}

export function useTimeFavorites(enabled = true) {
  const ws = useWs()
  return useQuery({
    queryKey: timeKeys.favorites(ws),
    queryFn: async () => (await unwrap(api.GET("/v1/time-favorites"))).items,
    enabled: Boolean(ws) && enabled,
    staleTime: 60_000,
  })
}

/** Time changes also move the dashboard and invoices (as on the web). */
function useInvalidate() {
  const qc = useQueryClient()
  const ws = useWs()
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: timeKeys.all(ws) }),
      qc.invalidateQueries({ queryKey: ["invoices", ws] }),
      qc.invalidateQueries({ queryKey: ["dashboard", ws] }),
    ])
}

/** What a screen passes to `mutate` (like TanStack's, results only). */
type Callbacks<R> = {
  onSuccess?: (result: R) => void
  onError?: (error: Error) => void
}

/**
 * Offline (or with time changes still waiting), time changes are queued
 * and shown at once (features/time-offline.ts); `onSuccess` gets the
 * entry as worked out on the phone. Online they're sent now, with an id
 * made here, and fall back to the queue if the connection drops.
 */
function sendOrQueue<R>(
  send: (cbs: {
    onSuccess: (r: R) => void
    onError: (e: Error) => void
  }) => void,
  queue: () => R | null,
  cbs: Callbacks<R> | undefined,
  queueNow: boolean
) {
  const offline = () => {
    const r = queue()
    if (r === null) return false
    cbs?.onSuccess?.(r)
    return true
  }
  if (queueNow && offline()) return
  send({
    onSuccess: (r) => cbs?.onSuccess?.(r),
    onError: (e) => {
      if (connectionLost(e) && offline()) return
      cbs?.onError?.(e)
    },
  })
}

type StartFields = StartTimerInput & {
  /** Names for the timer shown at once (from a favourite or entry). */
  names?: Partial<TimeEntry>
}

export function useStartTimer() {
  const qc = useQueryClient()
  const ws = useWs()
  const invalidate = useInvalidate()
  const m = useMutation({
    mutationFn: (body: StartTimerInput & { id: string; startedAt?: string }) =>
      unwrap(api.POST("/v1/time-entries/start", { body: body as never })),
    onSuccess: invalidate,
  })
  const mutate = (
    { names, ...body }: StartFields,
    cbs?: Callbacks<TimeEntry>
  ) => {
    const id = uuidv7()
    const at = body.startedAt ? new Date(body.startedAt) : new Date()
    sendOrQueue(
      (c) => m.mutate({ ...body, id }, c),
      () => (ws ? queueStart(qc, ws, body, { id, at, names }) : null),
      cbs,
      shouldQueueTime(qc)
    )
  }
  return { ...m, mutate }
}

/** Stop, clearing the timer at once (put back if the server says no). */
export function useStopTimer() {
  const qc = useQueryClient()
  const ws = useWs()
  const invalidate = useInvalidate()
  const m = useMutation({
    mutationFn: (body: { id?: string }) =>
      unwrap(api.POST("/v1/time-entries/stop", { body })),
    onMutate: async () => {
      const key = timeKeys.running(ws)
      await qc.cancelQueries({ queryKey: key })
      const prev = qc.getQueryData<TimeEntry | null>(key)
      qc.setQueryData(key, null)
      return { prev }
    },
    onError: (_e, _v, c) => {
      if (c?.prev !== undefined) qc.setQueryData(timeKeys.running(ws), c.prev)
    },
    onSettled: invalidate,
  })
  const mutate = (_v?: undefined, cbs?: Callbacks<TimeEntry>) => {
    const running = qc.getQueryData<TimeEntry | null>(timeKeys.running(ws))
    const at = new Date()
    sendOrQueue(
      (c) => m.mutate(running ? { id: running.id } : {}, c),
      () => (ws && running ? queueStop(qc, ws, running, at) : null),
      cbs,
      Boolean(running) && shouldQueueTime(qc, running ? [running.id] : [])
    )
  }
  return { ...m, mutate }
}

export function useUpdateRunning() {
  const qc = useQueryClient()
  const ws = useWs()
  const invalidate = useInvalidate()
  const m = useMutation({
    mutationFn: (body: UpdateRunningInput) =>
      unwrap(api.PATCH("/v1/time-entries/running", { body: body as never })),
    onSuccess: invalidate,
  })
  const mutate = (body: UpdateRunningInput, cbs?: Callbacks<TimeEntry>) => {
    const running = qc.getQueryData<TimeEntry | null>(timeKeys.running(ws))
    sendOrQueue(
      (c) => m.mutate(body, c),
      () => (ws && running ? queueUpdateRunning(qc, ws, running, body) : null),
      cbs,
      Boolean(running) && shouldQueueTime(qc, running ? [running.id] : [])
    )
  }
  return { ...m, mutate }
}

/** What to start again from an entry or a favourite. */
const startFrom = (e: {
  description: string | null
  projectId: string | null
  projectName: string | null
  clientName: string | null
  taskId: string | null
  taskTitle: string | null
  billable: boolean | null
  tags: { id: string }[]
}): StartFields => ({
  description: e.description ?? undefined,
  projectId: e.projectId,
  taskId: e.taskId,
  ...(e.billable === null ? {} : { billable: e.billable }),
  tagIds: e.tags.map((t) => t.id),
  names: {
    projectName: e.projectName,
    clientName: e.clientName,
    taskTitle: e.taskTitle,
  },
})

/** A new timer with the same description, project, task, tags and billable. */
export function useContinueEntry() {
  const qc = useQueryClient()
  const ws = useWs()
  const start = useStartTimer()
  const invalidate = useInvalidate()
  const m = useMutation({
    mutationFn: (id: string) =>
      unwrap(
        api.POST("/v1/time-entries/{id}/continue", { params: { path: { id } } })
      ),
    onSuccess: invalidate,
  })
  const mutate = (id: string, cbs?: Callbacks<TimeEntry>) => {
    // From the cached entry (works offline); the server's continue otherwise.
    const e = ws ? cachedEntry(qc, ws, id) : undefined
    if (e) start.mutate(startFrom(e), cbs)
    else m.mutate(id, cbs)
  }
  return { ...m, isPending: m.isPending || start.isPending, mutate }
}

/** Start a timer from a favourite (stops the running one). */
export function useStartFavorite() {
  const qc = useQueryClient()
  const ws = useWs()
  const start = useStartTimer()
  const invalidate = useInvalidate()
  const m = useMutation({
    mutationFn: (id: string) =>
      unwrap(
        api.POST("/v1/time-favorites/{id}/start", { params: { path: { id } } })
      ),
    onSuccess: invalidate,
  })
  const mutate = (id: string, cbs?: Callbacks<TimeEntry>) => {
    // From the cached favourite (works offline); the server's otherwise.
    const fav = qc
      .getQueryData<TimeFavorite[]>(timeKeys.favorites(ws))
      ?.find((f) => f.id === id)
    if (fav) start.mutate(startFrom(fav), cbs)
    else m.mutate(id, cbs)
  }
  return { ...m, isPending: m.isPending || start.isPending, mutate }
}

export { canTrackTime } from "@/lib/nav"

/**
 * While online, load what Time needs offline: this week's entries (as the
 * Time tab asks for them), the running timer, favourites and active
 * projects, so time can be tracked offline right after opening the app.
 * Skipped while offline time changes are syncing. Mount once.
 */
export function useKeepTimeReady() {
  const qc = useQueryClient()
  const ws = useWs()
  const enabled = canTrackTimeFor(useMe().data)
  const online = React.useSyncExternalStore(
    (cb) => onlineManager.subscribe(cb),
    () => onlineManager.isOnline()
  )
  const today =
    qc.getQueryData<{ today?: string }>(["dashboard", ws])?.today ??
    nowIn(
      qc.getQueryData<{ timezone?: string }>(["workspace", ws, "profile"])
        ?.timezone
    ).date
  React.useEffect(() => {
    if (!online || !ws || !enabled) return
    if (qc.isMutating({ mutationKey: [TIME_OFFLINE_ROOT] }) > 0) return
    const ready = { staleTime: 5 * 60_000 }
    const from = weekStartOf(today)
    const q: ListTimeEntriesQuery = {
      from,
      to: addDays(from, 6),
      memberId: "me",
    }
    void qc.prefetchQuery({
      queryKey: timeKeys.list(ws, q),
      queryFn: () =>
        unwrap(api.GET("/v1/time-entries", { params: { query: q } })),
      ...ready,
    })
    void qc.prefetchQuery({
      queryKey: timeKeys.running(ws),
      queryFn: async () =>
        (await unwrap(api.GET("/v1/time-entries/running"))).entry,
      ...ready,
    })
    void qc.prefetchQuery({
      queryKey: timeKeys.favorites(ws),
      queryFn: async () => (await unwrap(api.GET("/v1/time-favorites"))).items,
      ...ready,
    })
  }, [online, ws, enabled, today, qc])
}

/**
 * Undo a stop: start the same timer again from its original start, then
 * delete the stopped entry (in that order, so a failure never loses time).
 */
export function useUndoStop() {
  const qc = useQueryClient()
  const ws = useWs()
  const invalidate = useInvalidate()
  const m = useMutation({
    mutationFn: async ({ e, id }: { e: TimeEntry; id: string }) => {
      const { names: _names, ...body } = startFrom(e)
      await unwrap(
        api.POST("/v1/time-entries/start", {
          body: { ...body, id, startedAt: e.startedAt } as never,
        })
      )
      await unwrap(
        api.DELETE("/v1/time-entries/{id}", {
          params: { path: { id: e.id }, query: {} },
        })
      )
      return e
    },
    onSettled: invalidate,
  })
  const mutate = (e: TimeEntry, cbs?: Callbacks<TimeEntry>) => {
    const id = uuidv7()
    sendOrQueue(
      (c) => m.mutate({ e, id }, c),
      () => {
        if (!ws) return null
        const { names, ...body } = startFrom(e)
        queueStart(qc, ws, body, { id, at: new Date(e.startedAt), names })
        queueRemove(qc, ws, e)
        return e
      },
      cbs,
      shouldQueueTime(qc, [e.id])
    )
  }
  return { ...m, mutate }
}

/**
 * An entry from whichever time list is cached (there's no single-entry
 * GET; the edit sheet only opens from a list that's on screen).
 */
export function useCachedEntry(id: string | undefined): TimeEntry | null {
  const qc = useQueryClient()
  const ws = useWs()
  if (!id) return null
  for (const [, data] of qc.getQueriesData<TimeEntryList>({
    queryKey: [...timeKeys.all(ws), "list"],
  })) {
    const hit = data?.items.find((e) => e.id === id)
    if (hit) return hit
  }
  return null
}

/** Log a finished entry: start and end, or a date and duration. */
export function useCreateTimeEntry() {
  const qc = useQueryClient()
  const ws = useWs()
  const invalidate = useInvalidate()
  const m = useMutation({
    mutationFn: (body: CreateTimeEntryInput & { id: string }) =>
      unwrap(api.POST("/v1/time-entries", { body: body as never })),
    onSuccess: invalidate,
  })
  const mutate = (body: CreateTimeEntryInput, cbs?: Callbacks<TimeEntry>) => {
    const id = uuidv7()
    sendOrQueue(
      (c) => m.mutate({ ...body, id }, c),
      () => (ws ? queueCreate(qc, ws, body, id) : null),
      cbs,
      shouldQueueTime(qc)
    )
  }
  return { ...m, mutate }
}

export function useUpdateTimeEntry() {
  const qc = useQueryClient()
  const ws = useWs()
  const invalidate = useInvalidate()
  const m = useMutation({
    mutationFn: ({ id, ...body }: UpdateTimeEntryInput & { id: string }) =>
      unwrap(
        api.PATCH("/v1/time-entries/{id}", {
          params: { path: { id } },
          body: body as never,
        })
      ),
    onSuccess: (saved) => {
      // Its real `updatedAt`, for a later offline edit.
      if (ws) rememberSaved(qc, ws, saved)
      return invalidate()
    },
  })
  const mutate = (
    { id, ...body }: UpdateTimeEntryInput & { id: string },
    cbs?: Callbacks<TimeEntry>
  ) => {
    const current = ws ? cachedEntry(qc, ws, id) : undefined
    // Queued now: checked against the copy it was made from. After a send
    // whose answer was lost: not checked (it may have saved).
    if (ws && current && shouldQueueTime(qc, [id])) {
      cbs?.onSuccess?.(queueUpdate(qc, ws, current, body))
      return
    }
    sendOrQueue(
      (c) =>
        m.mutate({ id, ...body, expectedUpdatedAt: current?.updatedAt }, c),
      () =>
        ws && current
          ? queueUpdate(qc, ws, current, body, { checkConflict: false })
          : null,
      cbs,
      false
    )
  }
  return { ...m, mutate }
}

export function useDeleteTimeEntry() {
  const qc = useQueryClient()
  const ws = useWs()
  const invalidate = useInvalidate()
  const m = useMutation({
    mutationFn: ({
      id,
      expectedUpdatedAt,
    }: {
      id: string
      expectedUpdatedAt?: string
    }) =>
      unwrap(
        api.DELETE("/v1/time-entries/{id}", {
          params: {
            path: { id },
            query: expectedUpdatedAt ? { expectedUpdatedAt } : {},
          },
        })
      ),
    onSuccess: invalidate,
  })
  const mutate = (id: string, cbs?: Callbacks<unknown>) => {
    const current = ws ? cachedEntry(qc, ws, id) : undefined
    sendOrQueue<unknown>(
      (c) => m.mutate({ id, expectedUpdatedAt: current?.updatedAt }, c),
      () => {
        if (!ws || !current) return null
        queueRemove(qc, ws, current)
        return current
      },
      cbs,
      Boolean(current) && shouldQueueTime(qc, [id])
    )
  }
  return { ...m, mutate }
}

/** Why an entry can't be changed, or null when it can. */
export function entryLockReason(e: TimeEntry): string | null {
  if (e.isRunning) return "This is the running timer: change it from the timer."
  if (e.invoiceId)
    return `It's on invoice ${e.invoiceNumber ?? "(draft)"}, so it can't change. Delete that draft invoice on the web to free it.`
  if (e.periodLocked)
    return "Time before the workspace's lock date can't change."
  if (e.approvalLocked)
    return "This week's timesheet is submitted or approved, so its time can't change."
  return null
}
