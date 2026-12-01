import { describe, expect, it } from "vitest"

import {
  badgesFor,
  clientsBand,
  hoursBand,
  onTimeRate,
  type PortfolioActivity,
  pointsFrom,
  portfolioHandleSchema,
  progressToNext,
  stageFor,
} from "./portfolio.js"
import {
  updatePortfolioSchema,
  updatePortfolioServiceSchema,
  updatePortfolioWorkSchema,
} from "./portfolio.schema.js"

const activity = (
  over: Partial<PortfolioActivity> = {}
): PortfolioActivity => ({
  paidClients: 0,
  paidInvoices: 0,
  onTimeInvoices: 0,
  trackedSeconds: 0,
  paidMonths: 0,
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

  it("measures progress within the stage", () => {
    expect(progressToNext(0)).toBe(0)
    expect(progressToNext(25)).toBe(0.5)
    expect(progressToNext(125)).toBe(0.5)
    expect(progressToNext(5000)).toBe(1)
  })
})

describe("badges", () => {
  const now = new Date("2026-12-01T00:00:00.000Z")

  it("awards milestones once and keeps them", () => {
    const first = badgesFor(
      activity({ paidClients: 1, paidInvoices: 1 }),
      [],
      now
    )
    expect(first.map((b) => b.key)).toEqual(["firstPaidInvoice", "firstClient"])
    // Counts dropped later (a voided invoice): the badges stay, with their date.
    const later = badgesFor(activity(), first, new Date("2027-01-01"))
    expect(later).toEqual(first)
  })

  it("counts hours and a year on Billleaf", () => {
    const keys = badgesFor(
      activity({
        trackedSeconds: 1200 * 3600,
        since: "2025-11-01T00:00:00.000Z",
      }),
      [],
      now
    ).map((b) => b.key)
    expect(keys).toEqual(["hundredHours", "thousandHours", "oneYear"])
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
