import { z } from "zod"

import { PORTFOLIO_BADGE_KEYS, PORTFOLIO_TIERS } from "./portfolio.js"

/**
 * The yearly recap ("2026 on Billleaf"): shown on the public page, as a
 * share image and in an email, from 1 December to 31 January. Bands and
 * tiers only, like the rest of the page (ADR-0021).
 */

/**
 * The recap's year on `now` (UTC), or null out of season: December shows
 * the year so far, January the year just ended.
 */
export function recapYear(now: Date): number | null {
  const month = now.getUTCMonth()
  if (month === 11) return now.getUTCFullYear()
  if (month === 0) return now.getUTCFullYear() - 1
  return null
}

/** [1 January of `year`, 1 January of the next year) in UTC. */
export function yearRange(year: number) {
  return {
    from: new Date(Date.UTC(year, 0, 1)),
    to: new Date(Date.UTC(year + 1, 0, 1)),
  }
}

export const portfolioRecapSchema = z.object({
  year: z.number().int(),
  /** The leaf on 1 January and now (or at the year's end). */
  startLevel: z.number().int().min(1).max(15),
  startLevelName: z.string(),
  startStage: z.number().int().min(1).max(5),
  endLevel: z.number().int().min(1).max(15),
  endLevelName: z.string(),
  endStage: z.number().int().min(1).max(5),
  /** Badge tiers reached during the year (the highest per badge). */
  tiers: z.array(
    z.object({
      key: z.enum(
        PORTFOLIO_BADGE_KEYS as [
          (typeof PORTFOLIO_BADGE_KEYS)[number],
          ...(typeof PORTFOLIO_BADGE_KEYS)[number][],
        ]
      ),
      label: z.string(),
      tier: z.number().int().min(1).max(5),
      tierName: z.enum(PORTFOLIO_TIERS),
    })
  ),
  /** Clients paid and hours tracked during the year, as bands. */
  clientsBand: z.string().nullable(),
  hoursBand: z.string().nullable(),
  /** "Top 10%" in the category that year (the opt-in ranking). */
  rankBand: z.string().nullable(),
  category: z.string().nullable(),
})
export type PortfolioRecap = z.infer<typeof portfolioRecapSchema>
