import { describe, expect, it } from "vitest"

import {
  clientsBand,
  hoursBand,
  levelFor,
  longestMonthlyRun,
  nextGoal,
  nextTierOf,
  normalizeTiers,
  onTimeRate,
  type PortfolioActivity,
  PORTFOLIO_CATEGORIES,
  pointsFrom,
  portfolioCategorySchema,
  portfolioHandleSchema,
  rankBandFor,
  stageFor,
  tiersFor,
} from "./portfolio.js"
import {
  updatePortfolioSchema,
  updatePortfolioServiceSchema,
  updatePortfolioWorkSchema,
} from "./portfolio.schema.js"
import { recapYear, yearRange } from "./recap.schema.js"

const activity = (
  over: Partial<PortfolioActivity> = {}
): PortfolioActivity => ({
  paidClients: 0,
  paidInvoices: 0,
  onTimeInvoices: 0,
  trackedSeconds: 0,
  paidMonths: 0,
  bestStreak: 0,
  approvedTestimonials: 0,
  since: "2026-11-01T00:00:00.000Z",
  ...over,
})

describe("points and stages", () => {
  it("counts clients, paid invoices, hours and active months", () => {
    // 2 clients (40) + 3 invoices (15) + 25 h (2) + 2 months (20) = 77
    expect(
      pointsFrom(
        activity({
          paidClients: 2,
          paidInvoices: 3,
          trackedSeconds: 25 * 3600,
          paidMonths: 2,
        })
      )
    ).toBe(77)
  })

  it("grows from seed to tree at the thresholds", () => {
    expect(stageFor(0)).toBe(1)
    expect(stageFor(49)).toBe(1)
    expect(stageFor(50)).toBe(2)
    expect(stageFor(200)).toBe(3)
    expect(stageFor(600)).toBe(4)
    expect(stageFor(1500)).toBe(5)
    expect(stageFor(99_999)).toBe(5)
  })

  it("counts approved testimonials", () => {
    expect(pointsFrom(activity({ approvedTestimonials: 2 }))).toBe(30)
  })
})

describe("levels", () => {
  it("splits each stage into three levels", () => {
    expect(levelFor(0)).toMatchObject({
      level: 1,
      stage: 1,
      levelName: "Seed I",
    })
    expect(levelFor(16).level).toBe(1)
    expect(levelFor(17)).toMatchObject({ level: 2, levelName: "Seed II" })
    expect(levelFor(50)).toMatchObject({
      level: 4,
      stage: 2,
      levelName: "Sprout I",
    })
    expect(levelFor(466)).toMatchObject({ level: 9, levelName: "Leaf III" })
    expect(levelFor(1500)).toMatchObject({
      level: 13,
      stage: 5,
      levelName: "Tree I",
    })
    expect(levelFor(4000)).toMatchObject({
      level: 15,
      progress: 1,
      levelName: "Tree III",
    })
  })

  it("agrees with the stage and measures progress within the level", () => {
    for (const p of [0, 49, 50, 199, 200, 599, 600, 1499, 1500, 9000])
      expect(levelFor(p).stage).toBe(stageFor(p))
    expect(levelFor(75).progress).toBe(0.5)
  })
})

describe("badge tiers", () => {
  const now = new Date("2026-12-01T00:00:00.000Z")

  it("levels badges up at their thresholds", () => {
    const tiers = tiersFor(
      activity({
        paidClients: 7,
        paidInvoices: 12,
        trackedSeconds: 150 * 3600,
      }),
      [],
      now
    )
    expect(tiers.map((t) => [t.key, t.tier])).toEqual([
      ["clients", 2],
      ["hours", 2],
      ["invoices", 2],
    ])
  })

  it("keeps the highest tier ever reached, with its date", () => {
    const first = tiersFor(activity({ paidClients: 10 }), [], now)
    const later = tiersFor(
      activity({ paidClients: 4 }),
      first,
      new Date("2027-01-01")
    )
    expect(later).toEqual(first)
    const up = tiersFor(
      activity({ paidClients: 25 }),
      first,
      new Date("2027-02-01")
    )
    expect(up[0]).toEqual({
      key: "clients",
      tier: 4,
      earnedAt: "2027-02-01T00:00:00.000Z",
    })
  })

  it("needs five paid invoices before on-time counts", () => {
    const few = tiersFor(
      activity({ paidInvoices: 4, onTimeInvoices: 4 }),
      [],
      now
    )
    expect(few.find((t) => t.key === "onTime")).toBeUndefined()
    const many = tiersFor(
      activity({ paidInvoices: 20, onTimeInvoices: 19 }),
      [],
      now
    )
    expect(many.find((t) => t.key === "onTime")?.tier).toBe(4)
  })

  it("counts years, the streak and kind words", () => {
    const tiers = tiersFor(
      activity({
        since: "2023-11-01T00:00:00.000Z",
        bestStreak: 12,
        approvedTestimonials: 3,
      }),
      [],
      now
    )
    expect(Object.fromEntries(tiers.map((t) => [t.key, t.tier]))).toEqual({
      streak: 3,
      years: 3,
      kindWords: 2,
    })
  })

  it("names the next tier and the closest goal", () => {
    expect(nextTierOf("clients", 1)?.label).toBe("Silver at 5 clients")
    expect(nextTierOf("onTime", 0)?.label).toBe("Bronze at 75% paid on time")
    expect(nextTierOf("hours", 3)?.label).toBe("Platinum at 1,000 hours")
    expect(nextTierOf("clients", 5)).toBeNull()
    expect(nextTierOf("kindWords", 0)?.label).toBe("Bronze at 1 testimonial")
    expect(nextTierOf("years", 0)?.label).toBe("Bronze at 1 year")
    const a = activity({ paidClients: 4, trackedSeconds: 20 * 3600 })
    // 4 of 5 clients is closer than 20 of 100 hours.
    expect(nextGoal(a, tiersFor(a, [], now), now)).toBe(
      "Clients served: Silver at 5 clients"
    )
  })

  it("turns P1's badges into tiers", () => {
    expect(
      normalizeTiers([
        { key: "firstClient", earnedAt: "2026-11-01T00:00:00.000Z" },
        { key: "tenClients", earnedAt: "2026-11-20T00:00:00.000Z" },
        { key: "thousandHours", earnedAt: "2026-11-21T00:00:00.000Z" },
        { key: "gone", earnedAt: "2026-11-21T00:00:00.000Z" },
        { key: "years", tier: 1, earnedAt: "2026-11-22T00:00:00.000Z" },
      ])
    ).toEqual([
      { key: "clients", tier: 3, earnedAt: "2026-11-20T00:00:00.000Z" },
      { key: "hours", tier: 4, earnedAt: "2026-11-21T00:00:00.000Z" },
      { key: "years", tier: 1, earnedAt: "2026-11-22T00:00:00.000Z" },
    ])
  })
})

describe("monthly streak", () => {
  it("finds the longest run of consecutive months", () => {
    expect(longestMonthlyRun([])).toBe(0)
    expect(longestMonthlyRun(["2026-03"])).toBe(1)
    expect(
      longestMonthlyRun(["2026-01", "2025-11", "2025-12", "2026-03", "2026-01"])
    ).toBe(3)
    expect(
      longestMonthlyRun(["2025-12", "2026-01", "2026-02", "2026-02"])
    ).toBe(3)
  })
})

describe("bands", () => {
  it("never shows exact numbers", () => {
    expect(clientsBand(0)).toBeNull()
    expect(clientsBand(1)).toBe("1+")
    expect(clientsBand(7)).toBe("5+")
    expect(clientsBand(130)).toBe("100+")
    expect(hoursBand(9 * 3600)).toBeNull()
    expect(hoursBand(1234 * 3600)).toBe("1,000+")
  })

  it("rounds the on-time rate down to 5%, with enough invoices", () => {
    expect(onTimeRate(4, 4)).toBeNull()
    expect(onTimeRate(20, 19)).toBe(95)
    expect(onTimeRate(7, 5)).toBe(70)
  })
})

describe("handles", () => {
  it("takes short lowercase addresses and refuses reserved ones", () => {
    expect(portfolioHandleSchema.parse(" Mixin-Studio ")).toBe("mixin-studio")
    expect(portfolioHandleSchema.safeParse("ab").success).toBe(false)
    expect(portfolioHandleSchema.safeParse("-studio").success).toBe(false)
    expect(portfolioHandleSchema.safeParse("my_studio").success).toBe(false)
    expect(portfolioHandleSchema.safeParse("admin").success).toBe(false)
  })
})

describe("portfolio updates", () => {
  it("leave out fields that weren't sent, so they aren't cleared", () => {
    expect(
      updatePortfolioSchema.parse({ blocks: [{ key: "leaf", enabled: true }] })
    ).toEqual({ blocks: [{ key: "leaf", enabled: true }] })
    expect(updatePortfolioServiceSchema.parse({ position: 2 })).toEqual({
      position: 2,
    })
    expect(updatePortfolioWorkSchema.parse({ position: 1 })).toEqual({
      position: 1,
    })
    // Sent empty: cleared.
    expect(updatePortfolioSchema.parse({ tagline: "" })).toEqual({
      tagline: null,
    })
  })
})

describe("recap season", () => {
  it("shows this year in December and last year in January", () => {
    expect(recapYear(new Date("2026-12-01T00:00:00Z"))).toBe(2026)
    expect(recapYear(new Date("2027-01-31T23:59:59Z"))).toBe(2026)
    expect(recapYear(new Date("2027-02-01T00:00:00Z"))).toBeNull()
    expect(recapYear(new Date("2026-11-30T23:59:59Z"))).toBeNull()
  })

  it("covers the calendar year in UTC", () => {
    expect(yearRange(2026)).toEqual({
      from: new Date("2026-01-01T00:00:00Z"),
      to: new Date("2027-01-01T00:00:00Z"),
    })
  })
})

describe("ranking", () => {
  it("shows a band only with enough members, and only the top 25%", () => {
    expect(rankBandFor(1, 19)).toBeNull()
    expect(rankBandFor(1, 20)).toBe("Top 5%")
    expect(rankBandFor(1, 100)).toBe("Top 1%")
    expect(rankBandFor(2, 100)).toBe("Top 5%")
    expect(rankBandFor(10, 100)).toBe("Top 10%")
    expect(rankBandFor(25, 100)).toBe("Top 25%")
    expect(rankBandFor(26, 100)).toBeNull()
    expect(rankBandFor(0, 100)).toBeNull()
  })

  it("knows the categories", () => {
    expect(portfolioCategorySchema.parse("design")).toBe("design")
    expect(PORTFOLIO_CATEGORIES.media).toBe("Photo and video")
    expect(portfolioCategorySchema.safeParse("crypto").success).toBe(false)
  })
})
