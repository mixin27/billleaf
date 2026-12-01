import { z } from "zod"

/**
 * Page analytics for the owner (ADR-0023): counts per day, nothing about
 * who visited.
 */

/** What the public page reports (a beacon, no cookies). */
export const pageEventSchema = z.object({
  kind: z.enum(["view", "hire_open"]),
})
export type PageEvent = z.infer<typeof pageEventSchema>

export const portfolioStatsDaySchema = z.object({
  /** "2026-12-01" (UTC). */
  day: z.iso.date(),
  views: z.number().int(),
  visitors: z.number().int(),
  hireOpens: z.number().int(),
  hireRequests: z.number().int(),
})
export type PortfolioStatsDay = z.infer<typeof portfolioStatsDaySchema>

export const portfolioAnalyticsQuerySchema = z.object({
  days: z.coerce.number().int().min(7).max(90).default(30),
})

export const portfolioAnalyticsSchema = z.object({
  /** Every day of the range, oldest first (zeros included). */
  days: z.array(portfolioStatsDaySchema),
  totals: portfolioStatsDaySchema.omit({ day: true }),
})
export type PortfolioAnalytics = z.infer<typeof portfolioAnalyticsSchema>
