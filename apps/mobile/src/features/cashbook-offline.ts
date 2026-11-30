import {
  onlineManager,
  type QueryClient,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import {
  type Cashbook,
  type CashbookEntry,
  type CashbookFilter,
  type CreateCashbookEntryInput,
  type UpdateCashbookEntryInput,
  fromMinorUnits,
} from "@workspace/contracts"
import * as React from "react"
import { uuidv7 } from "uuidv7"

import { ApiError } from "@/lib/api"
import {
  addEntry,
  type EntryPages,
  removeEntry,
  replaceEntry,
  shiftBalance,
  signed,
} from "@/lib/cashbook-optimistic"
import { moneyPanes } from "@/lib/nav"
import {
  connectionLost,
  hasQueued as hasQueuedIn,
  othersQueued,
  queuedDefaults,
  queueMutation,
  registerOfflineDescriber,
  send,
  shouldQueue as shouldQueueIn,
  type OfflineRoot,
  type QueuedBase,
  useQueuedIds,
} from "@/lib/offline"
import { useWorkspaceStore } from "@/stores/workspace-store"

import {
  bookQuery,
  booksQuery,
  cashbookKeys,
  entriesQuery,
  optionsQuery,
} from "./cashbook"
import { useMe } from "./me"

/**
 * Cashbook entries added, changed or deleted without a connection
 * (ADR-0020, phase O1). Each change waits in TanStack Query's mutation
 * queue, saved to disk with the cached data, and is sent in order when
 * the phone is back online. The screen shows it at once (lib/
 * cashbook-optimistic.ts). The API makes sending one twice harmless: the
 * entry's id is made here, and edits say which copy they were made from.
 */

const ROOT = "cashbook-entry" satisfies OfflineRoot
const KEYS = {
  create: [ROOT, "create"],
  update: [ROOT, "update"],
  remove: [ROOT, "remove"],
} as const
type Kind = keyof typeof KEYS

/** One queue for every entry change, so they reach the API in order. */
const SCOPE = { id: "cashbook-entries" }

type Base = QueuedBase & { bookId: string }
type CreateVars = Base & { body: CreateCashbookEntryInput }
type UpdateVars = Base & {
  body: UpdateCashbookEntryInput
  expectedUpdatedAt?: string
}
type RemoveVars = Base & { expectedUpdatedAt?: string }
type Vars = { create: CreateVars; update: UpdateVars; remove: RemoveVars }

const entriesPath = (bookId: string) => `/v1/cashbooks/${bookId}/entries`
const expected = (at?: string) =>
  at ? `?expectedUpdatedAt=${encodeURIComponent(at)}` : ""

const run: { [K in Kind]: (v: Vars[K]) => Promise<unknown> } = {
  create: (v) =>
    send(v.ws, "POST", entriesPath(v.bookId), { ...v.body, id: v.id }).catch(
      (e: unknown) => {
        // Deleted (here, later in the queue) before this copy arrived.
        if (e instanceof ApiError && e.code === "cashbook_entry_deleted")
          return null
        throw e
      }
    ),
  update: (v) =>
    send(v.ws, "PATCH", `${entriesPath(v.bookId)}/${v.id}`, {
      ...v.body,
      ...(v.expectedUpdatedAt
        ? { expectedUpdatedAt: v.expectedUpdatedAt }
        : {}),
    }),
  remove: (v) =>
    send(
      v.ws,
      "DELETE",
      `${entriesPath(v.bookId)}/${v.id}${expected(v.expectedUpdatedAt)}`
    ).catch((e: unknown) => {
      // Never reached the server (its add failed): nothing to delete.
      if (e instanceof ApiError && e.status === 404) return null
      throw e
    }),
}

/** Why a queued change couldn't be saved, in words. */
function syncErrorMessage(kind: Kind, e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === "cashbook_entry_changed")
      return "An entry was changed on another device, so your offline change wasn't saved. The other version was kept."
    if (e.status === 404)
      return kind === "update"
        ? "An entry you changed offline was deleted on another device."
        : "A book you used offline was removed."
    if (e.status === 403)
      return "You can no longer change entries in a book you used offline."
  }
  return `An entry you saved offline couldn't be synced: ${e instanceof Error ? e.message : "unknown error"}`
}

/**
 * Teach the query client how to send queued entry changes, including
 * ones restored from disk after a restart. Call once, before the cache
 * is restored.
 */
/** A queued entry change in words, for the Offline changes screen. */
function describe(qc: QueryClient, kind: string, vars: unknown) {
  const v = vars as Partial<Vars["create"]>
  if (!v.ws || !v.bookId || !v.id) return { title: "A cashbook change" }
  const book = qc.getQueryData<Cashbook>(cashbookKeys.book(v.ws, v.bookId))
  const saved = listed(qc, v.ws, v.bookId, v.id)
  const type = v.body?.type ?? saved?.type
  const amount = v.body?.amount ?? saved?.amount
  const currency = book?.currency ?? "USD"
  const what = `${type === "out" ? "cash out" : "cash in"}${
    amount ? ` of ${fromMinorUnits(amount, currency)} ${currency}` : ""
  }`
  const verb =
    kind === "create" ? "Add" : kind === "update" ? "Change" : "Delete"
  const remark = v.body?.remark ?? saved?.remark
  return {
    title: `${verb} ${what}`,
    detail: [remark, book?.name].filter(Boolean).join(" · ") || undefined,
  }
}

export function registerCashbookOffline(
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
      // Keep the server's copy of the entry (its real `updatedAt`), so a
      // later offline edit is compared with what the server has.
      onSuccess: (saved, v) => {
        const { ws, bookId, id } = v as unknown as Base
        if (saved && kind !== "remove")
          qc.setQueryData(cashbookKeys.entry(ws, bookId, id), saved)
      },
      // The server's numbers replace the ones worked out on the phone, once
      // the last queued change is through (refetching earlier would hide
      // entries still waiting; this one still counts as running here).
      onSettled: (_d, _e, v) => {
        if (othersQueued(qc, ROOT)) return
        void qc.invalidateQueries({
          queryKey: cashbookKeys.all((v as unknown as Base).ws),
        })
      },
    })
  }
}

const queue = <K extends Kind>(qc: QueryClient, kind: K, vars: Vars[K]) =>
  queueMutation(qc, KEYS[kind], vars)

// ── What the screen shows at once ─────────────────────────────────────────

function patchCaches(
  qc: QueryClient,
  ws: string,
  bookId: string,
  pages: (d: EntryPages) => EntryPages,
  balanceDelta: number
) {
  // Every filtered list of the book (the change may not match a filter;
  // the refetch after syncing sorts that out).
  qc.setQueriesData<EntryPages>(
    { queryKey: [...cashbookKeys.book(ws, bookId), "entries"] },
    (d) => (d ? pages(d) : d)
  )
  if (balanceDelta) {
    qc.setQueryData<Cashbook>(cashbookKeys.book(ws, bookId), (b) =>
      b ? shiftBalance(b, balanceDelta) : b
    )
    qc.setQueriesData<Cashbook[]>(
      { queryKey: [...cashbookKeys.all(ws), "list"] },
      (list) =>
        list?.map((b) => (b.id === bookId ? shiftBalance(b, balanceDelta) : b))
    )
  }
}

/** The entry as a cached list of the book has it (with its balance). */
function listed(
  qc: QueryClient,
  ws: string,
  bookId: string,
  id: string
): CashbookEntry | undefined {
  for (const [, d] of qc.getQueriesData<EntryPages>({
    queryKey: [...cashbookKeys.book(ws, bookId), "entries"],
  })) {
    const e = d?.pages.flatMap((p) => p.items).find((x) => x.id === id)
    if (e) return e
  }
  return undefined
}

/** Names for the category and mode, from the cached lists. */
function optionName(
  qc: QueryClient,
  ws: string,
  bookId: string,
  kind: "categories" | "modes",
  id: string | null | undefined
) {
  if (!id) return null
  const list = qc.getQueryData<{ id: string; name: string }[]>(
    cashbookKeys.options(ws, bookId, kind)
  )
  return list?.find((o) => o.id === id)?.name ?? null
}

/** A book's view with no filters: what's kept ready for offline use. */
const ALL: CashbookFilter = {}

/**
 * A book that was never loaded on this phone still shows what's added to it
 * offline: start its list empty. (Its balance is only what's added here
 * until it syncs; loading books ahead, below, makes this rare.)
 */
function ensureList(qc: QueryClient, ws: string, bookId: string) {
  const key = cashbookKeys.entries(ws, bookId, ALL)
  if (qc.getQueryData(key)) return
  qc.setQueryData<EntryPages>(key, {
    pageParams: [1],
    pages: [
      {
        items: [],
        total: 0,
        page: 1,
        pageSize: 50,
        totals: { totalIn: 0, totalOut: 0, net: 0 },
      },
    ],
  })
}

/** At most this many books are kept ready (most recent first). */
const READY_BOOKS = 20

/**
 * While online, load every active book you can use (its latest entries,
 * categories and payment modes) so the cashbook works offline even for
 * books you haven't opened since signing in. Skipped while offline
 * changes are syncing, so a refetch can't hide them. Mount once.
 */
export function useKeepCashbooksReady() {
  const qc = useQueryClient()
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  const allowed = moneyPanes(useMe().data?.permissions).includes("cashbook")
  const online = React.useSyncExternalStore(
    (cb) => onlineManager.subscribe(cb),
    () => onlineManager.isOnline()
  )
  const books = useQuery({
    ...booksQuery(ws, false),
    enabled: Boolean(ws) && allowed,
  })
  React.useEffect(() => {
    if (!online || !ws || !books.data) return
    if (qc.isMutating({ mutationKey: [ROOT] }) > 0) return
    // Fresh enough: not reloaded on every visit.
    const ready = { staleTime: 5 * 60_000 }
    for (const b of books.data.slice(0, READY_BOOKS)) {
      if (b.archivedAt) continue
      void qc.prefetchQuery({ ...bookQuery(ws, b.id), ...ready })
      void qc.prefetchInfiniteQuery({
        ...entriesQuery(ws, b.id, ALL),
        ...ready,
      })
      for (const kind of ["categories", "modes"] as const)
        void qc.prefetchQuery({ ...optionsQuery(ws, b.id, kind), ...ready })
    }
  }, [online, ws, books.data, qc])
}

/**
 * Add an entry without waiting for the server. Returns its id (made here,
 * kept by the server).
 */
export function queueCreateEntry(
  qc: QueryClient,
  ws: string,
  bookId: string,
  body: CreateCashbookEntryInput & { entryDate: string; entryTime: string },
  me: { memberId: string; name: string } | null,
  id = uuidv7()
): string {
  const now = new Date().toISOString()
  const entry: CashbookEntry = {
    id,
    bookId,
    type: body.type,
    amount: body.amount,
    entryDate: body.entryDate,
    entryTime: body.entryTime,
    remark: body.remark ?? null,
    contactName: body.contactName ?? null,
    categoryId: body.categoryId ?? null,
    categoryName: optionName(qc, ws, bookId, "categories", body.categoryId),
    modeId: body.modeId ?? null,
    modeName: optionName(qc, ws, bookId, "modes", body.modeId),
    balance: 0,
    createdBy: me ? { ...me, you: true } : null,
    editable: true,
    edited: false,
    attachments: [],
    createdAt: now,
    updatedAt: now,
  }
  ensureList(qc, ws, bookId)
  patchCaches(qc, ws, bookId, (d) => addEntry(d, entry), signed(entry))
  // The detail view shows it too, with the balance it got in the list.
  qc.setQueryData(
    cashbookKeys.entry(ws, bookId, id),
    listed(qc, ws, bookId, id) ?? entry
  )
  queue(qc, "create", { ws, bookId, id, body })
  return id
}

/** Change an entry without waiting for the server. */
export function queueUpdateEntry(
  qc: QueryClient,
  ws: string,
  bookId: string,
  current: CashbookEntry,
  body: UpdateCashbookEntryInput,
  opts: { checkConflict?: boolean } = {}
) {
  const next = (e: CashbookEntry): CashbookEntry => ({
    ...e,
    ...(body.type ? { type: body.type } : {}),
    ...(body.amount ? { amount: body.amount } : {}),
    ...(body.entryDate ? { entryDate: body.entryDate } : {}),
    ...(body.entryTime ? { entryTime: body.entryTime } : {}),
    ...(body.remark !== undefined ? { remark: body.remark ?? null } : {}),
    ...(body.contactName !== undefined
      ? { contactName: body.contactName ?? null }
      : {}),
    ...(body.categoryId !== undefined
      ? {
          categoryId: body.categoryId ?? null,
          categoryName: optionName(
            qc,
            ws,
            bookId,
            "categories",
            body.categoryId
          ),
        }
      : {}),
    ...(body.modeId !== undefined
      ? {
          modeId: body.modeId ?? null,
          modeName: optionName(qc, ws, bookId, "modes", body.modeId),
        }
      : {}),
    edited: true,
  })
  const updated = next(current)
  patchCaches(
    qc,
    ws,
    bookId,
    (d) => replaceEntry(d, current.id, next),
    signed(updated) - signed(current)
  )
  qc.setQueryData(
    cashbookKeys.entry(ws, bookId, current.id),
    listed(qc, ws, bookId, current.id) ?? updated
  )
  queue(qc, "update", {
    ws,
    bookId,
    id: current.id,
    body,
    // Made from the server's copy: refuse it if that changed meanwhile. An
    // entry with changes still queued has no server copy to compare yet.
    // (Not after a send whose answer was lost: it may have saved, and
    // would then look like a change from another device.)
    expectedUpdatedAt:
      opts.checkConflict === false || hasQueued(qc, current.id)
        ? undefined
        : current.updatedAt,
  })
}

/** Delete entries without waiting for the server. */
export function queueRemoveEntries(
  qc: QueryClient,
  ws: string,
  bookId: string,
  entries: CashbookEntry[]
) {
  for (const e of entries) {
    patchCaches(qc, ws, bookId, (d) => removeEntry(d, e.id), -signed(e))
    queue(qc, "remove", {
      ws,
      bookId,
      id: e.id,
      expectedUpdatedAt: hasQueued(qc, e.id) ? undefined : e.updatedAt,
    })
  }
}

// ── What's waiting ────────────────────────────────────────────────────────

/** This entry has changes that haven't reached the server yet. */
export const hasQueued = (qc: QueryClient, id: string) =>
  hasQueuedIn(qc, ROOT, id)

/** Whether to queue a change rather than send it now. */
export const shouldQueue = (qc: QueryClient, ids: string[] = []) =>
  shouldQueueIn(qc, ROOT, ids)

/** Ids of entries with changes still waiting to sync. */
export const useQueuedEntryIds = () => useQueuedIds(ROOT)

export { connectionLost }
