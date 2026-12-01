import type { Portfolio } from "@workspace/contracts"

/** What the Account screen's portfolio row says and links to. */
export type PortfolioRow =
  | {
      kind: "published"
      /** billleaf.com/p/<handle> */
      url: string
      /** "Leaf · 3 badges" */
      subtitle: string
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
  const badges = leaf?.badges.length ?? 0
  const parts = [
    leaf
      ? `${leaf.stageName[0]!.toUpperCase()}${leaf.stageName.slice(1)}`
      : null,
    badges ? `${badges} badge${badges === 1 ? "" : "s"}` : null,
  ].filter(Boolean)
  const url = `${webUrl.replace(/\/$/, "")}/p/${handle}`
  return {
    kind: "published",
    url,
    subtitle: [url.replace(/^https?:\/\//, ""), ...parts].join(" · "),
  }
}
