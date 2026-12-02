import { type Duration, durationRange } from "./cashbook"

/** The periods Home's cashbook card can show. */
export const WALLET_PERIODS = [
  "today",
  "this_week",
  "this_month",
  "last_month",
] as const satisfies readonly Duration[]
export type WalletPeriod = (typeof WALLET_PERIODS)[number]

export const WALLET_PERIOD_LABELS: Record<WalletPeriod, string> = {
  today: "Today",
  this_week: "This week",
  this_month: "This month",
  last_month: "Last month",
}

/** Shorter, for the card's period buttons (the full label is read out). */
export const WALLET_PERIOD_SHORT: Record<WalletPeriod, string> = {
  today: "Today",
  this_week: "Week",
  this_month: "Month",
  last_month: "Last month",
}

/** At most this many books are summed (one report each). */
export const MAX_WALLET_BOOKS = 10

export function walletRange(period: WalletPeriod, today: string) {
  return durationRange(period, today) as { from: string; to: string }
}

type Book = { id: string; currency: string; balance: number }

/**
 * The books the card adds up: the picked book alone, or, for "All" (or a
 * picked book that's gone), every book you didn't leave out. `left` is how
 * many books "All" skips, so the card can say so.
 */
export function walletBooks<B extends Book>(
  books: B[],
  picked: string | null,
  excluded: readonly string[]
): { books: B[]; single: B | null; left: number } {
  const one = picked ? books.find((b) => b.id === picked) : undefined
  if (one) return { books: [one], single: one, left: 0 }
  const counted = books.filter((b) => !excluded.includes(b.id))
  return { books: counted, single: null, left: books.length - counted.length }
}

export type WalletPage = {
  currency: string
  count: number
  /** Cash on hand now, from the book list. */
  balance: number
  /** For the period, once every book's report is in. */
  totalIn?: number
  totalOut?: number
  closing?: number
}

/**
 * One page per currency (most books first), with the period's totals
 * summed from each book's report. A currency's totals stay undefined
 * until all its books have reported, so a half-sum never shows.
 */
export function walletPages(
  books: Book[],
  reports: Map<
    string,
    { totalIn: number; totalOut: number; closingBalance: number }
  >
): WalletPage[] {
  const by = new Map<string, WalletPage & { missing: boolean }>()
  for (const b of books) {
    const p = by.get(b.currency) ?? {
      currency: b.currency,
      count: 0,
      balance: 0,
      totalIn: 0,
      totalOut: 0,
      closing: 0,
      missing: false,
    }
    p.count += 1
    p.balance += b.balance
    const r = reports.get(b.id)
    if (!r) p.missing = true
    else {
      p.totalIn! += r.totalIn
      p.totalOut! += r.totalOut
      p.closing! += r.closingBalance
    }
    by.set(b.currency, p)
  }
  return [...by.values()]
    .sort((a, b) => b.count - a.count)
    .map(({ missing, ...p }) =>
      missing
        ? { ...p, totalIn: undefined, totalOut: undefined, closing: undefined }
        : p
    )
}
