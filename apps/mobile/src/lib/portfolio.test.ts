import type { Portfolio } from "@workspace/contracts"
import { describe, expect, it } from "vitest"

import { portfolioRow } from "./portfolio"

const page = (
  over: Partial<Portfolio["settings"]> = {},
  inquiries = 0
): Portfolio => ({
  settings: {
    handle: "folio",
    published: true,
    publishedAt: "2026-12-01T00:00:00.000Z",
    tagline: null,
    about: null,
    location: null,
    languages: [],
    website: null,
    blocks: [],
    hireEnabled: true,
    hireIntro: null,
    category: null,
    ranked: false,
    ...over,
  },
  services: [],
  work: [],
  snapshot: {
    stage: 2,
    stageName: "sprout",
    level: 5,
    levelName: "Sprout II",
    progress: 0.4,
    points: 80,
    badges: [
      {
        key: "clients",
        label: "Clients served",
        tier: 2,
        tierName: "Silver",
        earnedAt: "2026-12-01T00:00:00.000Z",
        next: { tierName: "Gold", threshold: 10, label: "Gold at 10 clients" },
      },
      {
        key: "invoices",
        label: "Paid invoices",
        tier: 1,
        tierName: "Bronze",
        earnedAt: "2026-12-01T00:00:00.000Z",
        next: {
          tierName: "Silver",
          threshold: 10,
          label: "Silver at 10 paid invoices",
        },
      },
    ],
    nextGoal: "Clients served: Gold at 10 clients",
    rank: null,
    stats: { clients: "1+", hours: null, onTimeRate: null, since: 2026 },
    computedAt: "2026-12-01T00:00:00.000Z",
  },
  showcase: false,
  recap: null,
  pending: { testimonials: 0, inquiries },
})

describe("portfolioRow", () => {
  it("links to a published page, with its level and tiers", () => {
    expect(portfolioRow(page(), "https://billleaf.com/")).toEqual({
      kind: "published",
      url: "https://billleaf.com/p/folio",
      subtitle: "billleaf.com/p/folio · Sprout II · 3 of 35 tiers",
      recap: null,
    })
  })

  it("mentions new Hire me requests", () => {
    expect(portfolioRow(page({}, 2), "https://billleaf.com")).toMatchObject({
      subtitle:
        "billleaf.com/p/folio · Sprout II · 3 of 35 tiers · 2 new inquiries",
    })
  })

  it("offers the yearly recap in season", () => {
    const p = page()
    p.recap = {
      year: 2026,
      startLevel: 2,
      startLevelName: "Seed II",
      startStage: 1,
      endLevel: 5,
      endLevelName: "Sprout II",
      endStage: 2,
      tiers: [],
      clientsBand: "1+",
      hoursBand: null,
      rankBand: null,
      category: null,
    }
    expect(portfolioRow(p, "https://billleaf.com")).toMatchObject({
      recap: {
        year: 2026,
        url: "https://billleaf.com/p/folio/recap-image",
        subtitle: "Seed II to Sprout II",
      },
    })
    expect(portfolioRow(page(), "https://billleaf.com")).toMatchObject({
      recap: null,
    })
  })

  it("asks to set it up while unpublished or without an address", () => {
    expect(
      portfolioRow(page({ published: false }), "https://billleaf.com")?.kind
    ).toBe("setup")
    expect(
      portfolioRow(page({ handle: null }), "https://billleaf.com")?.kind
    ).toBe("setup")
  })

  it("shows nothing before the page loads", () => {
    expect(portfolioRow(undefined, "https://billleaf.com")).toBeNull()
  })
})
