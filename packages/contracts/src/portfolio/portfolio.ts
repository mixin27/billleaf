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
  /** Each testimonial the owner approved. */
  testimonial: 15,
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
  /** The longest run of consecutive months with a paid invoice. */
  bestStreak: number
  /** Testimonials the owner approved. */
  approvedTestimonials: number
  /** When the workspace was created (ISO). */
  since: string
}

export function pointsFrom(a: PortfolioActivity): number {
  const hours = a.trackedSeconds / 3600
  return (
    a.paidClients * PORTFOLIO_POINTS.client +
    a.paidInvoices * PORTFOLIO_POINTS.paidInvoice +
    Math.floor(hours / 10) * PORTFOLIO_POINTS.per10Hours +
    a.paidMonths * PORTFOLIO_POINTS.activeMonth +
    a.approvedTestimonials * PORTFOLIO_POINTS.testimonial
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

/**
 * Points needed for each of the 15 leaf levels: three per stage (Sprout I,
 * II, III), so progress shows more often. Each stage's first level starts
 * at its STAGE_FROM.
 */
export const LEVEL_FROM = [
  0, 17, 34, 50, 100, 150, 200, 333, 466, 600, 900, 1200, 1500, 2500, 4000,
] as const

export type PortfolioLevel = {
  /** 1 to 15. */
  level: number
  /** 1 (seed) to 5 (tree). */
  stage: number
  stageName: PortfolioStageName
  /** "Sprout II". */
  levelName: string
  /** Towards the next level, 0 to 1 (1 at the top). */
  progress: number
}

const ROMAN = ["I", "II", "III"] as const

export function levelFor(points: number): PortfolioLevel {
  let i = 0
  LEVEL_FROM.forEach((from, j) => {
    if (points >= from) i = j
  })
  const stage = Math.floor(i / 3) + 1
  const stageName = PORTFOLIO_STAGES[stage - 1]!
  const next = LEVEL_FROM[i + 1]
  const progress =
    next === undefined
      ? 1
      : Math.max(
          0,
          Math.min(1, (points - LEVEL_FROM[i]!) / (next - LEVEL_FROM[i]!))
        )
  return {
    level: i + 1,
    stage,
    stageName,
    levelName: `${stageName[0]!.toUpperCase()}${stageName.slice(1)} ${ROMAN[i % 3]}`,
    progress,
  }
}

/** Badge tiers, lowest first. Each tier changes the badge's shape. */
export const PORTFOLIO_TIERS = [
  "Bronze",
  "Silver",
  "Gold",
  "Platinum",
  "Diamond",
] as const
export type PortfolioTierName = (typeof PORTFOLIO_TIERS)[number]

const years = (a: PortfolioActivity, now: Date) =>
  Math.floor((now.getTime() - Date.parse(a.since)) / (365.25 * 24 * 3600_000))

/**
 * The badges: each levels up through five tiers at these thresholds
 * (rounded numbers, so a tier never reveals an exact count).
 */
export const PORTFOLIO_BADGES = {
  clients: {
    label: "Clients served",
    unit: "clients",
    one: "client",
    thresholds: [1, 5, 10, 25, 50],
    value: (a: PortfolioActivity) => a.paidClients,
  },
  hours: {
    label: "Hours tracked",
    unit: "hours",
    one: "hour",
    thresholds: [10, 100, 500, 1000, 5000],
    value: (a: PortfolioActivity) => a.trackedSeconds / 3600,
  },
  invoices: {
    label: "Paid invoices",
    unit: "paid invoices",
    one: "paid invoice",
    thresholds: [1, 10, 50, 100, 500],
    value: (a: PortfolioActivity) => a.paidInvoices,
  },
  onTime: {
    label: "Paid on time",
    unit: "% paid on time",
    one: "% paid on time",
    thresholds: [75, 85, 90, 95, 98],
    value: (a: PortfolioActivity) =>
      onTimeRate(a.paidInvoices, a.onTimeInvoices) ?? 0,
  },
  streak: {
    label: "Monthly streak",
    unit: "months in a row",
    one: "month in a row",
    thresholds: [3, 6, 12, 24, 36],
    value: (a: PortfolioActivity) => a.bestStreak,
  },
  years: {
    label: "Years on Billleaf",
    unit: "years",
    one: "year",
    thresholds: [1, 2, 3, 5, 10],
    value: (a: PortfolioActivity, now: Date) => years(a, now),
  },
  kindWords: {
    label: "Kind words",
    unit: "testimonials",
    one: "testimonial",
    thresholds: [1, 3, 10, 25, 50],
    value: (a: PortfolioActivity) => a.approvedTestimonials,
  },
} as const satisfies Record<
  string,
  {
    label: string
    unit: string
    /** The unit for exactly one ("1 client"). */
    one: string
    thresholds: readonly [number, number, number, number, number]
    value: (a: PortfolioActivity, now: Date) => number
  }
>
export type PortfolioBadgeKey = keyof typeof PORTFOLIO_BADGES
export const PORTFOLIO_BADGE_KEYS = Object.keys(
  PORTFOLIO_BADGES
) as PortfolioBadgeKey[]

/** A badge at a tier (1 Bronze to 5 Diamond), and when it got there. */
export type EarnedTier = {
  key: PortfolioBadgeKey
  tier: number
  earnedAt: string
}

/** "Silver at 5 clients"; null at Diamond. */
export function nextTierOf(key: PortfolioBadgeKey, tier: number) {
  if (tier >= PORTFOLIO_TIERS.length) return null
  const b = PORTFOLIO_BADGES[key]
  const threshold = b.thresholds[tier]!
  const tierName = PORTFOLIO_TIERS[tier]!
  const amount =
    key === "onTime"
      ? `${threshold}${b.unit}`
      : `${threshold.toLocaleString("en-US")} ${threshold === 1 ? b.one : b.unit}`
  return { tierName, threshold, label: `${tierName} at ${amount}` }
}

/** P1's one-off badges, as the tier each one proves. */
const LEGACY: Record<string, [PortfolioBadgeKey, number]> = {
  firstPaidInvoice: ["invoices", 1],
  firstClient: ["clients", 1],
  tenClients: ["clients", 3],
  hundredHours: ["hours", 2],
  thousandHours: ["hours", 4],
  oneYear: ["years", 1],
}

/**
 * Saved badges in either shape (P1's `{ key, earnedAt }` or tiers), as
 * tiers: the highest per badge, in PORTFOLIO_BADGES order.
 */
export function normalizeTiers(
  saved: readonly { key: string; tier?: number; earnedAt: string }[]
): EarnedTier[] {
  const best = new Map<PortfolioBadgeKey, EarnedTier>()
  for (const s of saved) {
    const [key, tier] =
      s.key in PORTFOLIO_BADGES && s.tier
        ? [s.key as PortfolioBadgeKey, s.tier]
        : (LEGACY[s.key] ?? [null, 0])
    if (!key || tier < 1) continue
    const had = best.get(key)
    if (!had || tier > had.tier)
      best.set(key, { key, tier: Math.min(tier, 5), earnedAt: s.earnedAt })
  }
  return PORTFOLIO_BADGE_KEYS.flatMap((k) => {
    const t = best.get(k)
    return t ? [t] : []
  })
}

/** The tier `value` reaches for a badge (0: none yet). */
function tierFor(key: PortfolioBadgeKey, value: number): number {
  let tier = 0
  PORTFOLIO_BADGES[key].thresholds.forEach((t, i) => {
    if (value >= t) tier = i + 1
  })
  return tier
}

/**
 * Each badge's tier: the highest ever reached (kept even if counts drop
 * later), dated when it was reached. In PORTFOLIO_BADGES order; badges
 * not started yet are left out.
 */
export function tiersFor(
  a: PortfolioActivity,
  previous: readonly EarnedTier[],
  now: Date
): EarnedTier[] {
  const had = new Map(previous.map((t) => [t.key, t]))
  return PORTFOLIO_BADGE_KEYS.flatMap((key) => {
    const reached = tierFor(key, PORTFOLIO_BADGES[key].value(a, now))
    const before = had.get(key)
    if (before && before.tier >= reached) return [before]
    return reached > 0
      ? [{ key, tier: reached, earnedAt: now.toISOString() }]
      : []
  })
}

/**
 * The goal to show next: the badge closest (by share of the way) to its
 * next tier. Null once everything is Diamond.
 */
export function nextGoal(
  a: PortfolioActivity,
  tiers: readonly EarnedTier[],
  now: Date
): string | null {
  const at = new Map(tiers.map((t) => [t.key, t.tier]))
  let best: { label: string; share: number } | null = null
  for (const key of PORTFOLIO_BADGE_KEYS) {
    const tier = at.get(key) ?? 0
    const next = nextTierOf(key, tier)
    if (!next) continue
    const share = PORTFOLIO_BADGES[key].value(a, now) / next.threshold
    if (!best || share > best.share)
      best = {
        label: `${PORTFOLIO_BADGES[key].label}: ${next.label}`,
        share,
      }
  }
  return best?.label ?? null
}

/**
 * The longest run of consecutive months in `months` ("YYYY-MM", any
 * order, duplicates fine).
 */
export function longestMonthlyRun(months: readonly string[]): number {
  const idx = [
    ...new Set(
      months.map((m) => {
        const [y, mo] = m.split("-").map(Number)
        return y! * 12 + (mo! - 1)
      })
    ),
  ].sort((x, y) => x - y)
  let best = 0
  let run = 0
  idx.forEach((v, i) => {
    run = i > 0 && v === idx[i - 1]! + 1 ? run + 1 : 1
    best = Math.max(best, run)
  })
  return best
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

/** What a business does, for the opt-in ranking (ADR-0024). */
export const PORTFOLIO_CATEGORIES = {
  design: "Design",
  development: "Development",
  writing: "Writing and content",
  marketing: "Marketing",
  media: "Photo and video",
  consulting: "Consulting",
  other: "Other",
} as const
export type PortfolioCategory = keyof typeof PORTFOLIO_CATEGORIES
export const portfolioCategorySchema = z.enum(
  Object.keys(PORTFOLIO_CATEGORIES) as [
    PortfolioCategory,
    ...PortfolioCategory[],
  ]
)

/** A category ranks only with at least this many opted-in pages. */
export const RANK_MIN_MEMBERS = 20

/** The bands a rank is shown as; below the last, nothing is shown. */
export const RANK_BANDS = [
  { share: 0.01, label: "Top 1%" },
  { share: 0.05, label: "Top 5%" },
  { share: 0.1, label: "Top 10%" },
  { share: 0.25, label: "Top 25%" },
] as const

/**
 * The band for being `position` (1 = most points this year) out of
 * `members`, or null: too few members, or below the top 25%.
 */
export function rankBandFor(position: number, members: number): string | null {
  if (members < RANK_MIN_MEMBERS || position < 1) return null
  const share = position / members
  return RANK_BANDS.find((b) => share <= b.share)?.label ?? null
}
