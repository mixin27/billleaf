import { describe, expect, it } from "vitest"

import { ago, inboxPath } from "./inbox"

describe("inboxPath", () => {
  it("opens the screens a push can open", () => {
    for (const path of [
      "/quote/0b8f6c1e-1d2a-4c3b-9e8f-7a6b5c4d3e2f",
      "/contract/abc",
      "/invoice/abc",
      "/approval/abc",
      "/time?week=2026-11-30",
      "/time",
      "/",
      "/notifications",
    ])
      expect(inboxPath({ path })).toBe(path)
  })

  it("opens nothing without a path, or for one this app doesn't have", () => {
    expect(inboxPath({ path: null })).toBeNull()
    expect(inboxPath({ path: "/billing" })).toBeNull()
    expect(inboxPath({ path: "/quote/abc/extra" })).toBeNull()
  })
})

describe("ago", () => {
  const now = Date.parse("2026-12-05T12:00:00Z")
  it("says how long ago, then the date after a week", () => {
    expect(ago("2026-12-05T11:59:30Z", now)).toMatch(/now/)
    expect(ago("2026-12-05T11:00:00Z", now)).toMatch(/1 hr/)
    expect(ago("2026-12-04T12:00:00Z", now)).toMatch(/yesterday/i)
    expect(ago("2026-11-01T12:00:00Z", now)).toMatch(/2026/)
  })
})
