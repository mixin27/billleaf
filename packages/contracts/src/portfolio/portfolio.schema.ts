import { z } from "zod"

import { optionalText } from "../common/locale.js"
import { currencyCodeSchema } from "../common/money.js"
import { publicTestimonialSchema } from "./feedback.schema.js"
import { portfolioRecapSchema } from "./recap.schema.js"
import {
  PORTFOLIO_BADGE_KEYS,
  portfolioCategorySchema,
  PORTFOLIO_STAGES,
  PORTFOLIO_TIERS,
  type PortfolioBadgeKey,
  portfolioHandleSchema,
} from "./portfolio.js"

/** The blocks of the public page, in the order the owner picks. */
export const portfolioBlockKeySchema = z.enum([
  "profile",
  "services",
  "work",
  "stats",
  "leaf",
  "testimonials",
])
export type PortfolioBlockKey = z.infer<typeof portfolioBlockKeySchema>

/** Blocks that need the plan's portfolioShowcase feature. */
export const SHOWCASE_BLOCKS: readonly PortfolioBlockKey[] = [
  "work",
  "stats",
  "testimonials",
]

/** A new page's blocks: everything on, in this order. */
export const DEFAULT_PORTFOLIO_BLOCKS: PortfolioBlock[] = [
  { key: "profile", enabled: true },
  { key: "services", enabled: true },
  { key: "work", enabled: true },
  { key: "stats", enabled: true },
  { key: "leaf", enabled: true },
  { key: "testimonials", enabled: true },
]

export const portfolioBlockSchema = z.object({
  key: portfolioBlockKeySchema,
  enabled: z.boolean(),
})
export type PortfolioBlock = z.infer<typeof portfolioBlockSchema>

const blocksSchema = z
  .array(portfolioBlockSchema)
  .max(6)
  .refine(
    (b) => new Set(b.map((x) => x.key)).size === b.length,
    "Each block once"
  )

const languages = z.array(z.string().trim().min(1).max(40)).max(10)

const website = z
  .url()
  .max(300)
  .nullish()
  .transform((v) => v ?? null)

// ── Settings (owner) ──────────────────────────────────────────────────────

export const portfolioSettingsSchema = z.object({
  handle: z.string().nullable(),
  published: z.boolean(),
  publishedAt: z.iso.datetime().nullable(),
  tagline: z.string().nullable(),
  about: z.string().nullable(),
  location: z.string().nullable(),
  languages: z.array(z.string()),
  website: z.string().nullable(),
  blocks: z.array(portfolioBlockSchema),
  /** The "Hire me" button and form on the page. */
  hireEnabled: z.boolean(),
  /** A line above the form ("Booking projects for March"). */
  hireIntro: z.string().nullable(),
  /** What the business does (the ranking compares within it). */
  category: portfolioCategorySchema.nullable(),
  /** Opted in to the ranking (ADR-0024). */
  ranked: z.boolean(),
})
export type PortfolioSettings = z.infer<typeof portfolioSettingsSchema>

/**
 * Fields left out stay as they are (`.partial()`: without it, the
 * nullish-to-null transforms would turn a missing field into null and clear
 * it).
 */
export const updatePortfolioSchema = z
  .object({
    handle: portfolioHandleSchema,
    tagline: optionalText(120),
    about: optionalText(600),
    location: optionalText(100),
    languages,
    website,
    blocks: blocksSchema,
    hireEnabled: z.boolean(),
    hireIntro: optionalText(300),
    category: portfolioCategorySchema.nullable(),
    ranked: z.boolean(),
  })
  .partial()
  .refine((v) => !v.ranked || v.category !== null, {
    message: "Pick what you do to join the ranking",
    path: ["category"],
  })
export type UpdatePortfolioInput = z.input<typeof updatePortfolioSchema>

export const publishPortfolioSchema = z.object({ published: z.boolean() })

export const portfolioHandleCheckQuerySchema = z.object({
  handle: z.string().max(60),
})
export const portfolioHandleCheckSchema = z.object({
  handle: z.string(),
  available: z.boolean(),
  /** Why not (taken, reserved, invalid). */
  reason: z.string().nullable(),
})

// ── Services ──────────────────────────────────────────────────────────────

export const portfolioServiceSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  /** "From" price in minor units, with its currency (both or neither). */
  fromAmount: z.number().int().nullable(),
  currency: z.string().nullable(),
  position: z.number().int(),
})
export type PortfolioService = z.infer<typeof portfolioServiceSchema>

const serviceFields = {
  title: z.string().trim().min(1, "Required").max(80),
  description: optionalText(300),
  fromAmount: z
    .number()
    .int()
    .positive()
    .max(1_000_000_000_00)
    .nullish()
    .transform((v) => v ?? null),
  currency: currencyCodeSchema.nullish().transform((v) => v ?? null),
  position: z.number().int().min(0).max(1000).optional(),
}
const priceNeedsCurrency = (v: {
  fromAmount?: number | null
  currency?: string | null
}) => !v.fromAmount || Boolean(v.currency)

export const createPortfolioServiceSchema = z
  .object(serviceFields)
  .refine(priceNeedsCurrency, {
    message: "Pick the price's currency",
    path: ["currency"],
  })
export type CreatePortfolioServiceInput = z.input<
  typeof createPortfolioServiceSchema
>

/** Fields left out stay as they are (see updatePortfolioSchema). */
export const updatePortfolioServiceSchema = z
  .object(serviceFields)
  .partial()
  .refine(priceNeedsCurrency, {
    message: "Pick the price's currency",
    path: ["currency"],
  })
export type UpdatePortfolioServiceInput = z.input<
  typeof updatePortfolioServiceSchema
>

// ── Selected work ─────────────────────────────────────────────────────────

export const portfolioWorkSchema = z.object({
  id: z.string(),
  projectId: z.string().nullable(),
  title: z.string(),
  summary: z.string().nullable(),
  tags: z.array(z.string()),
  year: z.number().int().nullable(),
  /** Shown publicly; set only with the client's OK. */
  clientName: z.string().nullable(),
  position: z.number().int(),
})
export type PortfolioWork = z.infer<typeof portfolioWorkSchema>

const workFields = {
  projectId: z
    .uuid()
    .nullish()
    .transform((v) => v ?? null),
  title: z.string().trim().min(1, "Required").max(100),
  summary: optionalText(500),
  tags: z.array(z.string().trim().min(1).max(30)).max(8).optional(),
  year: z
    .number()
    .int()
    .min(1970)
    .max(2100)
    .nullish()
    .transform((v) => v ?? null),
  clientName: optionalText(120),
  position: z.number().int().min(0).max(1000).optional(),
}

export const createPortfolioWorkSchema = z.object(workFields)
export type CreatePortfolioWorkInput = z.input<typeof createPortfolioWorkSchema>

/** Fields left out stay as they are (see updatePortfolioSchema). */
export const updatePortfolioWorkSchema = z.object(workFields).partial()
export type UpdatePortfolioWorkInput = z.input<typeof updatePortfolioWorkSchema>

// ── The leaf and stats (from the daily snapshot) ──────────────────────────

export const portfolioStatsSchema = z.object({
  /** "50+", or null when there's nothing to show yet. */
  clients: z.string().nullable(),
  hours: z.string().nullable(),
  /** Rounded down to 5; null with fewer than 5 paid invoices. */
  onTimeRate: z.number().int().nullable(),
  /** Year the workspace started on Billleaf. */
  since: z.number().int(),
})
export type PortfolioStats = z.infer<typeof portfolioStatsSchema>

export const portfolioBadgeSchema = z.object({
  key: z.enum(
    PORTFOLIO_BADGE_KEYS as [PortfolioBadgeKey, ...PortfolioBadgeKey[]]
  ),
  /** "Clients served". */
  label: z.string(),
  /** 1 (Bronze) to 5 (Diamond). */
  tier: z.number().int().min(1).max(5),
  tierName: z.enum(PORTFOLIO_TIERS),
  /** When this tier was reached. */
  earnedAt: z.iso.datetime(),
  /** What the next tier needs ("Silver at 5 clients"); null at Diamond. */
  next: z
    .object({
      tierName: z.enum(PORTFOLIO_TIERS),
      threshold: z.number(),
      label: z.string(),
    })
    .nullable(),
})
export type PortfolioBadge = z.infer<typeof portfolioBadgeSchema>

export const portfolioLeafSchema = z.object({
  /** 1 (seed) to 5 (tree). */
  stage: z.number().int().min(1).max(5),
  stageName: z.enum(PORTFOLIO_STAGES),
  /** 1 to 15, three per stage. */
  level: z.number().int().min(1).max(15),
  /** "Sprout II". */
  levelName: z.string(),
  /** Towards the next level, 0 to 1. */
  progress: z.number().min(0).max(1),
  /** Badges started so far, each at its tier. */
  badges: z.array(portfolioBadgeSchema),
  /** The closest next tier ("Hours tracked: Silver at 100 hours"). */
  nextGoal: z.string().nullable(),
  /**
   * "Top 10%" in the category this year (ADR-0024): only when opted in,
   * the category has enough members, and the page is in the top 25%.
   */
  rank: z
    .object({
      band: z.string(),
      category: z.string(),
      year: z.number().int(),
    })
    .nullable(),
})
export type PortfolioLeaf = z.infer<typeof portfolioLeafSchema>

export const portfolioSnapshotSchema = portfolioLeafSchema.extend({
  /** Owner only (never on the public page). */
  points: z.number().int(),
  stats: portfolioStatsSchema,
  computedAt: z.iso.datetime(),
})
export type PortfolioSnapshot = z.infer<typeof portfolioSnapshotSchema>

// ── What the owner's settings screen loads ────────────────────────────────

export const portfolioSchema = z.object({
  settings: portfolioSettingsSchema,
  services: z.array(portfolioServiceSchema),
  work: z.array(portfolioWorkSchema),
  snapshot: portfolioSnapshotSchema.nullable(),
  /** The plan includes work, stats and block order. */
  showcase: z.boolean(),
  /** The yearly recap, in season only (December and January). */
  recap: portfolioRecapSchema.nullable(),
  /** Waiting for the owner: testimonials to review, new inquiries. */
  pending: z.object({
    testimonials: z.number().int(),
    inquiries: z.number().int(),
  }),
})
export type Portfolio = z.infer<typeof portfolioSchema>

// ── The public page (only what may be shown) ──────────────────────────────

export const publicPortfolioSchema = z.object({
  handle: z.string(),
  name: z.string(),
  /** Path of the logo on the API (/v1/public/portfolio/<handle>/logo). */
  logoPath: z.string().nullable(),
  tagline: z.string().nullable(),
  about: z.string().nullable(),
  location: z.string().nullable(),
  languages: z.array(z.string()),
  website: z.string().nullable(),
  /** Enabled, allowed blocks, in order. */
  blocks: z.array(portfolioBlockKeySchema),
  services: z.array(portfolioServiceSchema.omit({ position: true })),
  work: z.array(portfolioWorkSchema.omit({ position: true, projectId: true })),
  stats: portfolioStatsSchema.nullable(),
  leaf: portfolioLeafSchema.nullable(),
  /** Approved testimonials (empty unless the block is shown). */
  testimonials: z.array(publicTestimonialSchema),
  /** The "Hire me" button. */
  hire: z.object({ enabled: z.boolean(), intro: z.string().nullable() }),
  /** The yearly recap, in season only (December and January). */
  recap: portfolioRecapSchema.nullable(),
})
export type PublicPortfolio = z.infer<typeof publicPortfolioSchema>
