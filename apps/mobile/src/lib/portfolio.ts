import { PORTFOLIO_BADGE_KEYS, type Portfolio } from "@workspace/contracts"

/** What the Account screen's portfolio row says and links to. */
export type PortfolioRow =
  | {
      kind: "published"
      /** billleaf.com/p/<handle> */
      url: string
      /** "Leaf · 3 badges" */
      subtitle: string
      /** In season (December, January): the yearly recap image. */
      recap: { year: number; url: string; subtitle: string } | null
    }
  | { kind: "setup"; subtitle: string }

/**
 * The portfolio row for `p`, or null when there's nothing to show (no page
 * data). `webUrl` is the web app's origin.
 */
export function portfolioRow(
  p: Portfolio | undefined,
  webUrl: string
): PortfolioRow | null {
  if (!p) return null
  const { handle, published } = p.settings
  if (!published || !handle)
    return {
      kind: "setup",
      subtitle: "A public page for your business. Set it up on the web.",
    }
  const leaf = p.snapshot
  // Tiers earned across all badges (each badge has 5).
  const tiers = leaf?.badges.reduce((n, b) => n + b.tier, 0) ?? 0
  const parts = [
    leaf?.levelName ?? null,
    tiers ? `${tiers} of ${PORTFOLIO_BADGE_KEYS.length * 5} tiers` : null,
    p.pending.inquiries
      ? `${p.pending.inquiries} new ${p.pending.inquiries === 1 ? "inquiry" : "inquiries"}`
      : null,
  ].filter(Boolean)
  const url = `${webUrl.replace(/\/$/, "")}/p/${handle}`
  return {
    kind: "published",
    url,
    subtitle: [url.replace(/^https?:\/\//, ""), ...parts].join(" · "),
    recap: p.recap
      ? {
          year: p.recap.year,
          url: `${url}/recap-image`,
          subtitle:
            p.recap.endLevel > p.recap.startLevel
              ? `${p.recap.startLevelName} to ${p.recap.endLevelName}`
              : p.recap.endLevelName,
        }
      : null,
  }
}
