import { describe, expect, it } from "vitest"

import { homeSections, moveItem } from "./home-sections"

const owner = {
  permissions: [
    "cashbook.create",
    "invoice.read",
    "payment.read",
    "time.track",
    "time.read",
  ],
  plan: { features: { timeTracking: true } },
}
const staff = {
  permissions: ["time.track"],
  plan: { features: { timeTracking: true } },
}

describe("homeSections", () => {
  it("shows every section you can use, in the default order", () => {
    expect(homeSections(owner, null).map((s) => s.key)).toEqual([
      "wallet",
      "quickActions",
      "attention",
      "time",
      "owed",
      "received",
      "books",
    ])
  })

  it("drops sections your role can't see", () => {
    expect(homeSections(staff, null).map((s) => s.key)).toEqual([
      "wallet",
      "quickActions",
      "attention",
      "time",
    ])
  })

  it("keeps your order and what you hid", () => {
    const r = homeSections(owner, [
      { key: "owed", visible: true },
      { key: "wallet", visible: false },
      { key: "quickActions", visible: true },
      { key: "attention", visible: true },
      { key: "time", visible: true },
      { key: "received", visible: true },
      { key: "books", visible: true },
    ])
    expect(r[0]).toEqual({ key: "owed", visible: true })
    expect(r[1]).toEqual({ key: "wallet", visible: false })
  })

  it("adds a new section after the one it follows by default", () => {
    const r = homeSections(owner, [
      { key: "books", visible: true },
      { key: "wallet", visible: true },
      { key: "quickActions", visible: false },
      { key: "attention", visible: true },
      { key: "owed", visible: true },
      { key: "received", visible: true },
    ])
    // "time" is new here: it follows "attention".
    expect(r.map((s) => s.key)).toEqual([
      "books",
      "wallet",
      "quickActions",
      "attention",
      "time",
      "owed",
      "received",
    ])
    expect(r[4]!.visible).toBe(true)
  })

  it("ignores unknown and repeated keys", () => {
    const r = homeSections(owner, [
      { key: "nope" as never, visible: true },
      { key: "time", visible: false },
      { key: "time", visible: true },
    ])
    expect(r.filter((s) => s.key === "time")).toEqual([
      { key: "time", visible: false },
    ])
    expect(r).toHaveLength(7)
  })
})

describe("moveItem", () => {
  it("moves down and up, clamped", () => {
    expect(moveItem(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"])
    expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"])
    expect(moveItem(["a", "b", "c"], 1, 9)).toEqual(["a", "c", "b"])
  })
})
