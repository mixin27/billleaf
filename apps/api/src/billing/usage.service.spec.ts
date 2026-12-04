import { describe, expect, it } from "vitest"

import { monthStartUtc } from "./usage.service.js"

describe("monthStartUtc", () => {
  it("is local midnight on the 1st, as UTC", () => {
    const now = new Date("2026-12-04T10:00:00Z")
    expect(monthStartUtc("Asia/Yangon", now).toISOString()).toBe(
      "2026-11-30T17:30:00.000Z"
    )
    expect(monthStartUtc("UTC", now).toISOString()).toBe(
      "2026-12-01T00:00:00.000Z"
    )
    expect(monthStartUtc("America/New_York", now).toISOString()).toBe(
      "2026-12-01T05:00:00.000Z"
    )
  })
  it("uses the local month near the boundary", () => {
    // 1 Dec 20:00 UTC is already 2 Dec in Yangon; 30 Nov 20:00 UTC is 1 Dec.
    expect(
      monthStartUtc(
        "Asia/Yangon",
        new Date("2026-11-30T20:00:00Z")
      ).toISOString()
    ).toBe("2026-11-30T17:30:00.000Z")
  })
})
