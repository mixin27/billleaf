import type { InfiniteData } from "@tanstack/react-query"
import type {
  Cashbook,
  CashbookEntry,
  CashbookEntryList,
} from "@workspace/contracts"

/**
 * What a queued (offline) change does to the cached copies, so the screen
 * shows it at once: the entry list (newest first, each row with the
 * balance after it), its totals and the book's balance. The server's
 * numbers replace these once the change syncs.
 */

export type EntryPages = InfiniteData<CashbookEntryList>

/** + for cash in, − for cash out. */
export const signed = (e: Pick<CashbookEntry, "type" | "amount">) =>
  e.type === "in" ? e.amount : -e.amount

/** Newest first, like the API: date, then time (a new entry goes above
 * others at the same minute, being the latest added). */
const newer = (a: CashbookEntry, b: CashbookEntry) =>
  a.entryDate !== b.entryDate
    ? a.entryDate > b.entryDate
    : a.entryTime.slice(0, 5) > b.entryTime.slice(0, 5)

function withTotals(
  page: CashbookEntryList,
  change: { in: number; out: number; count: number }
): CashbookEntryList {
  const totalIn = page.totals.totalIn + change.in
  const totalOut = page.totals.totalOut + change.out
  return {
    ...page,
    total: page.total + change.count,
    totals: { totalIn, totalOut, net: totalIn - totalOut },
  }
}

const inOut = (e: CashbookEntry, sign: 1 | -1) => ({
  in: e.type === "in" ? sign * e.amount : 0,
  out: e.type === "out" ? sign * e.amount : 0,
})

/** Apply `fn` to every row (and its place: page, index) in order. */
function mapRows(
  data: EntryPages,
  fn: (e: CashbookEntry, at: number) => CashbookEntry | null
): EntryPages {
  let at = 0
  return {
    ...data,
    pages: data.pages.map((p) => ({
      ...p,
      items: p.items
        .map((e) => fn(e, at++))
        .filter((e): e is CashbookEntry => e !== null),
    })),
  }
}

const indexOf = (data: EntryPages, id: string) =>
  data.pages.flatMap((p) => p.items).findIndex((e) => e.id === id)

/** A new entry: in its place by date and time; newer rows' balances move. */
export function addEntry(data: EntryPages, entry: CashbookEntry): EntryPages {
  const rows = data.pages.flatMap((p) => p.items)
  let at = rows.findIndex((e) => !newer(e, entry))
  if (at === -1) at = rows.length
  const older = rows[at]
  const balance = (older?.balance ?? 0) + signed(entry)
  const placed = { ...entry, balance }
  // Rows before `at` are newer: they now include this entry.
  const shifted = mapRows(data, (e, i) =>
    i < at ? { ...e, balance: e.balance + signed(entry) } : e
  )
  // Insert into the page that holds position `at` (the first page when
  // the list is empty).
  let left = at
  const pages = shifted.pages.map((p, pi) => {
    if (left < 0) return p
    const last = pi === shifted.pages.length - 1
    if (left <= p.items.length && (left < p.items.length || last)) {
      const items = [...p.items]
      items.splice(left, 0, placed)
      left = -1
      return { ...p, items }
    }
    left -= p.items.length
    return p
  })
  const [first, ...rest] = pages
  if (!first) return data
  return {
    ...shifted,
    pages: [withTotals(first, { ...inOut(entry, 1), count: 1 }), ...rest],
  }
}

/** A changed entry: its fields, and the balances from it up. */
export function replaceEntry(
  data: EntryPages,
  id: string,
  next: (old: CashbookEntry) => CashbookEntry
): EntryPages {
  const at = indexOf(data, id)
  if (at === -1) return data
  const old = data.pages.flatMap((p) => p.items)[at]!
  const updated = next(old)
  const delta = signed(updated) - signed(old)
  const mapped = mapRows(data, (e, i) =>
    i === at
      ? { ...updated, balance: old.balance + delta }
      : i < at
        ? { ...e, balance: e.balance + delta }
        : e
  )
  const [first, ...rest] = mapped.pages
  if (!first) return data
  const change = {
    in: inOut(updated, 1).in + inOut(old, -1).in,
    out: inOut(updated, 1).out + inOut(old, -1).out,
    count: 0,
  }
  return { ...mapped, pages: [withTotals(first, change), ...rest] }
}

/** A deleted entry: gone, and newer rows' balances no longer include it. */
export function removeEntry(data: EntryPages, id: string): EntryPages {
  const at = indexOf(data, id)
  if (at === -1) return data
  const old = data.pages.flatMap((p) => p.items)[at]!
  const mapped = mapRows(data, (e, i) =>
    i === at ? null : i < at ? { ...e, balance: e.balance - signed(old) } : e
  )
  const [first, ...rest] = mapped.pages
  if (!first) return data
  return {
    ...mapped,
    pages: [withTotals(first, { ...inOut(old, -1), count: -1 }), ...rest],
  }
}

/** The book's balance after a change of `delta` (minor units). */
export const shiftBalance = <B extends Pick<Cashbook, "balance">>(
  book: B,
  delta: number
): B => ({ ...book, balance: book.balance + delta })
