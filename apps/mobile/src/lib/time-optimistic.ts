import type {
  ListTimeEntriesQuery,
  TimeEntry,
  TimeEntryList,
} from "@workspace/contracts"

/**
 * What a queued (offline) time change does to the cached time lists, so
 * the screen shows it at once. The server's lists replace these once the
 * change syncs. Offline changes are always your own time.
 */

/** Would this list (by its query) include the entry? */
export function listIncludes(q: ListTimeEntriesQuery, e: TimeEntry): boolean {
  if (e.entryDate < q.from || e.entryDate > q.to) return false
  // Someone else's list: your own entries aren't in it.
  if (q.memberId && q.memberId !== "me" && q.memberId !== e.memberId)
    return false
  if (q.projectId && q.projectId !== e.projectId) return false
  if (q.tagId && !e.tags.some((t) => t.id === q.tagId)) return false
  if (q.billable && String(e.billable) !== q.billable) return false
  if (q.uninvoiced && e.invoiceId) return false
  return true
}

/** Newest first, like the API: date, then start. */
const newestFirst = (a: TimeEntry, b: TimeEntry) =>
  a.entryDate !== b.entryDate
    ? b.entryDate.localeCompare(a.entryDate)
    : b.startedAt.localeCompare(a.startedAt)

/** Totals count finished entries only (a running timer has no duration). */
function withTotals(items: TimeEntry[]): TimeEntryList {
  const finished = items.filter((e) => e.durationSeconds !== null)
  return {
    items,
    totalSeconds: finished.reduce((s, e) => s + e.durationSeconds!, 0),
    billableSeconds: finished
      .filter((e) => e.billable)
      .reduce((s, e) => s + e.durationSeconds!, 0),
  }
}

/** Add or replace an entry: in its place if the list includes it, else out. */
export function putEntry(
  list: TimeEntryList,
  q: ListTimeEntriesQuery,
  e: TimeEntry
): TimeEntryList {
  const items = list.items.filter((x) => x.id !== e.id)
  if (listIncludes(q, e)) items.push(e)
  return withTotals(items.sort(newestFirst))
}

/** Take an entry out. */
export function dropEntry(list: TimeEntryList, id: string): TimeEntryList {
  if (!list.items.some((x) => x.id === id)) return list
  return withTotals(list.items.filter((x) => x.id !== id))
}

/** A running timer, stopped at `endedAt`. */
export function stopped(e: TimeEntry, endedAt: Date): TimeEntry {
  const start = Date.parse(e.startedAt)
  const end = Math.max(endedAt.getTime(), start)
  return {
    ...e,
    endedAt: new Date(end).toISOString(),
    durationSeconds: Math.max(1, Math.round((end - start) / 1000)),
    isRunning: false,
  }
}
