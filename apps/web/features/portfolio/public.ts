import {
  PORTFOLIO_BADGE_KEYS,
  portfolioHandleSchema,
  type PortfolioStats,
  type PublicPortfolio,
} from "@workspace/contracts"

import { env } from "@/lib/env"

/**
 * Seconds a public page is cached: short, so unpublishing and edits show
 * within a minute.
 */
export const PUBLIC_PORTFOLIO_REVALIDATE = 60

/**
 * A published portfolio, fetched on the server (and cached for a minute),
 * or null when there's none at `handle`.
 */
export async function fetchPublicPortfolio(
  handle: string
): Promise<PublicPortfolio | null> {
  if (!portfolioHandleSchema.safeParse(handle).success) return null
  const res = await fetch(
    `${env.NEXT_PUBLIC_API_URL}/v1/public/portfolio/${handle}`,
    { next: { revalidate: PUBLIC_PORTFOLIO_REVALIDATE } }
  )
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`Portfolio request failed (${res.status})`)
  return (await res.json()) as PublicPortfolio
}

/** The logo's absolute URL on the API. */
export function publicLogoUrl(p: PublicPortfolio): string | null {
  return p.logoPath ? `${env.NEXT_PUBLIC_API_URL}${p.logoPath}` : null
}

/** The stats block as short lines ("10+ clients served"). */
export function statLines(
  s: PortfolioStats
): { value: string; label: string }[] {
  return [
    s.clients ? { value: s.clients, label: "clients served" } : null,
    s.hours ? { value: s.hours, label: "hours tracked" } : null,
    s.onTimeRate !== null
      ? { value: `${s.onTimeRate}%`, label: "of invoices paid on time" }
      : null,
    { value: String(s.since), label: "joined Billleaf" },
  ].filter((x) => x !== null)
}

/**
 * The share card's frame by leaf stage (index 0 is a seed): rarer as the
 * business grows. Shared by the share image and its preview in settings.
 */
export const CARD_RARITY = [
  { name: "Common", frame: "#D3D1C7", ink: "#444441" },
  { name: "Uncommon", frame: "#9FE1CB", ink: "#085041" },
  { name: "Rare", frame: "#85B7EB", ink: "#0C447C" },
  { name: "Epic", frame: "#AFA9EC", ink: "#3C3489" },
  { name: "Legendary", frame: "#FAC775", ink: "#633806" },
] as const

/** "9 of 35 tiers": every badge has five. */
export function tierCount(badges: readonly { tier: number }[]) {
  const earned = badges.reduce((n, b) => n + b.tier, 0)
  return `${earned} of ${PORTFOLIO_BADGE_KEYS.length * 5} tiers`
}
