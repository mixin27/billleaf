import type { Portfolio } from "@workspace/contracts"
import { describe, expect, it } from "vitest"

import { portfolioRow } from "./portfolio"

const page = (over: Partial<Portfolio["settings"]> = {}): Portfolio => ({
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
    ...over,
  },
  services: [],
  work: [],
  snapshot: {
    stage: 2,
    stageName: "sprout",
    progress: 0.4,
    points: 80,
    badges: [
      {
        key: "firstClient",
        label: "First client",
        earnedAt: "2026-12-01T00:00:00.000Z",
      },
      {
        key: "firstPaidInvoice",
        label: "First paid invoice",
        earnedAt: "2026-12-01T00:00:00.000Z",
      },
    ],
    stats: { clients: "1+", hours: null, onTimeRate: null, since: 2026 },
    computedAt: "2026-12-01T00:00:00.000Z",
  },
  showcase: false,
})

describe("portfolioRow", () => {
  it("links to a published page, with its stage and badges", () => {
    expect(portfolioRow(page(), "https://billleaf.com/")).toEqual({
      kind: "published",
      url: "https://billleaf.com/p/folio",
      subtitle: "billleaf.com/p/folio · Sprout · 2 badges",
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
