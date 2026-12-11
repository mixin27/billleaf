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
    expect(ago("2026-12-05T11:59:30Z", now)).toBe("just now")
    expect(ago("2026-12-05T11:55:00Z", now)).toBe("5 min ago")
    expect(ago("2026-12-05T11:00:00Z", now)).toBe("1 hr ago")
    expect(ago("2026-12-04T12:00:00Z", now)).toBe("yesterday")
    expect(ago("2026-12-02T12:00:00Z", now)).toBe("3 days ago")
    expect(ago("2026-11-01T12:00:00Z", now)).toMatch(/2026/)
  })

  it("treats a time a little in the future (clock skew) as just now", () => {
    expect(ago("2026-12-05T12:00:20Z", now)).toBe("just now")
  })

  it("works without Intl.RelativeTimeFormat, which Hermes doesn't have", () => {
    const intl = Intl as { RelativeTimeFormat?: unknown }
    const saved = intl.RelativeTimeFormat
    delete intl.RelativeTimeFormat
    try {
      expect(ago("2026-12-05T11:00:00Z", now)).toBe("1 hr ago")
      expect(ago("2026-12-04T12:00:00Z", now)).toBe("yesterday")
    } finally {
      intl.RelativeTimeFormat = saved
    }
  })
})
