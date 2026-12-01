import { z } from "zod"

/**
 * The public portfolio's rules (docs/product/portfolio.md): how activity
 * becomes points, a growth stage and badges, and how stats are shown as
 * bands. Pure, so the API's snapshot job and the screens agree. Nothing
 * here ever sees money.
 */

/** The leaf grows through these, from the first sign of business. */
export const PORTFOLIO_STAGES = [
  "seed",
  "sprout",
  "leaf",
  "branch",
  "tree",
] as const
export type PortfolioStageName = (typeof PORTFOLIO_STAGES)[number]

/** Points needed to reach each stage (same order as PORTFOLIO_STAGES). */
export const STAGE_FROM = [0, 50, 200, 600, 1500] as const

/** Points per thing that happened (starting values, to tune). */
export const PORTFOLIO_POINTS = {
  /** Each distinct client with a fully paid invoice. */
  client: 20,
  /** Each fully paid invoice. */
  paidInvoice: 5,
  /** Every 10 hours tracked. */
  per10Hours: 1,
  /** Each month with a paid invoice. */
  activeMonth: 10,
} as const

/** What the snapshot job counts (only things that happened). */
export type PortfolioActivity = {
  /** Distinct clients with at least one fully paid invoice. */
  paidClients: number
  /** Fully paid, issued invoices. */
  paidInvoices: number
  /** Of those, paid in full by their due date. */
  onTimeInvoices: number
  /** Finished time entries, in seconds. */
  trackedSeconds: number
  /** Months with at least one invoice paid in full. */
  paidMonths: number
  /** When the workspace was created (ISO). */
  since: string
}

export function pointsFrom(a: PortfolioActivity): number {
  const hours = a.trackedSeconds / 3600
  return (
    a.paidClients * PORTFOLIO_POINTS.client +
    a.paidInvoices * PORTFOLIO_POINTS.paidInvoice +
    Math.floor(hours / 10) * PORTFOLIO_POINTS.per10Hours +
    a.paidMonths * PORTFOLIO_POINTS.activeMonth
  )
}

/** Stage 1 (seed) to 5 (tree). */
export function stageFor(points: number): number {
  let stage = 1
  STAGE_FROM.forEach((from, i) => {
    if (points >= from) stage = i + 1
  })
  return stage
}

/** How far towards the next stage, 0 to 1 (1 once it's a tree). */
export function progressToNext(points: number): number {
  const stage = stageFor(points)
  if (stage >= STAGE_FROM.length) return 1
  const from = STAGE_FROM[stage - 1]!
  const to = STAGE_FROM[stage]!
  return Math.max(0, Math.min(1, (points - from) / (to - from)))
}

/** Milestones: earned once and kept. */
export const PORTFOLIO_BADGES = {
  firstPaidInvoice: "First paid invoice",
  firstClient: "First client",
  tenClients: "10 clients",
  hundredHours: "100 hours",
  thousandHours: "1,000 hours",
  oneYear: "One year on Billleaf",
} as const
export type PortfolioBadgeKey = keyof typeof PORTFOLIO_BADGES

export type EarnedBadge = { key: PortfolioBadgeKey; earnedAt: string }

const earned: Record<
  PortfolioBadgeKey,
  (a: PortfolioActivity, now: Date) => boolean
> = {
  firstPaidInvoice: (a) => a.paidInvoices >= 1,
  firstClient: (a) => a.paidClients >= 1,
  tenClients: (a) => a.paidClients >= 10,
  hundredHours: (a) => a.trackedSeconds >= 100 * 3600,
  thousandHours: (a) => a.trackedSeconds >= 1000 * 3600,
  oneYear: (a, now) =>
    now.getTime() - Date.parse(a.since) >= 365 * 24 * 3600_000,
}

/**
 * The badges earned so far: the ones already earned (kept even if counts
 * drop later) plus any new ones, dated `now`. In the order of
 * PORTFOLIO_BADGES.
 */
export function badgesFor(
  a: PortfolioActivity,
  previous: readonly EarnedBadge[],
  now: Date
): EarnedBadge[] {
  const had = new Map(previous.map((b) => [b.key, b.earnedAt]))
  return (Object.keys(PORTFOLIO_BADGES) as PortfolioBadgeKey[]).flatMap(
    (key) => {
      const at = had.get(key)
      if (at) return [{ key, earnedAt: at }]
      return earned[key](a, now) ? [{ key, earnedAt: now.toISOString() }] : []
    }
  )
}

const band = (value: number, steps: readonly number[]) => {
  const hit = [...steps].reverse().find((s) => value >= s)
  return hit === undefined ? null : `${hit.toLocaleString("en-US")}+`
}

/** "50+": never the exact number. Null below the first step. */
export const clientsBand = (n: number) => band(n, [1, 5, 10, 25, 50, 100])

/** "1,000+": hours tracked, rounded down to a band. */
export const hoursBand = (seconds: number) =>
  band(seconds / 3600, [10, 50, 100, 500, 1000, 5000])

/**
 * Share of invoices paid by their due date, rounded down to 5%. Only with
 * enough paid invoices (5) to mean something.
 */
export function onTimeRate(paid: number, onTime: number): number | null {
  if (paid < 5) return null
  return Math.floor(((onTime / paid) * 100) / 5) * 5
}

/** Words a handle can't be (routes, the brand, confusables). */
export const RESERVED_HANDLES: ReadonlySet<string> = new Set([
  "about",
  "account",
  "admin",
  "api",
  "app",
  "billing",
  "billleaf",
  "blog",
  "contact",
  "dashboard",
  "docs",
  "help",
  "home",
  "login",
  "me",
  "new",
  "official",
  "portal",
  "portfolio",
  "pricing",
  "privacy",
  "settings",
  "signin",
  "signup",
  "support",
  "terms",
  "www",
])

/** The page's address: billleaf.com/p/<handle>. */
export const portfolioHandleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "At least 3 characters")
  .max(30, "At most 30 characters")
  .regex(
    /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/,
    "Letters, numbers and dashes; not starting or ending with a dash"
  )
  .refine((h) => !RESERVED_HANDLES.has(h), "That address is reserved")
