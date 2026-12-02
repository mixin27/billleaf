import { describe, expect, it } from "vitest"

import { createTimeShareSchema, timeShareRange } from "./time-shares.schema.js"

describe("timeShareRange", () => {
  // 2026-12-02 is a Wednesday.
  const today = "2026-12-02"
  it("covers whole weeks from Monday", () => {
    expect(timeShareRange("this_week", today)).toEqual({
      from: "2026-11-30",
      to: "2026-12-06",
    })
    expect(timeShareRange("last_week", today)).toEqual({
      from: "2026-11-23",
      to: "2026-11-29",
    })
  })

  it("covers whole months", () => {
    expect(timeShareRange("this_month", today)).toEqual({
      from: "2026-12-01",
      to: "2026-12-31",
    })
    expect(timeShareRange("last_month", "2026-03-10")).toEqual({
      from: "2026-02-01",
      to: "2026-02-28",
    })
  })

  it("uses fixed dates as given", () => {
    expect(
      timeShareRange("custom", today, { from: "2026-01-01", to: "2026-01-31" })
    ).toEqual({ from: "2026-01-01", to: "2026-01-31" })
  })
})

describe("createTimeShareSchema", () => {
  it("needs both dates for fixed dates, at most a year apart", () => {
    expect(
      createTimeShareSchema.safeParse({ name: "Q1", period: "custom" }).success
    ).toBe(false)
    expect(
      createTimeShareSchema.safeParse({
        name: "Two years",
        period: "custom",
        from: "2025-01-01",
        to: "2026-12-31",
      }).success
    ).toBe(false)
    expect(
      createTimeShareSchema.safeParse({ name: "Month", period: "this_month" })
        .data
    ).toMatchObject({ showAmounts: false, projectIds: [], clientId: null })
  })
})
