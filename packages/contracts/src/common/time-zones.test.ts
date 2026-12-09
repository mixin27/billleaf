import { describe, expect, it } from "vitest"

import {
  currentZoneName,
  isTimeZone,
  sameClock,
  timeZoneCity,
  timeZoneLabel,
  timeZoneSchema,
  zoneCaption,
  utcOffsetLabel,
} from "./time-zones.js"

const JAN = Date.UTC(2026, 0, 15)
const JUL = Date.UTC(2026, 6, 15)

describe("time zones", () => {
  it("knows real zones and refuses made-up ones", () => {
    expect(isTimeZone("Asia/Yangon")).toBe(true)
    expect(isTimeZone("UTC")).toBe(true)
    expect(isTimeZone("Mars/Olympus")).toBe(false)
    expect(isTimeZone("")).toBe(false)
    expect(timeZoneSchema.safeParse("Asia/Yangon").success).toBe(true)
    expect(timeZoneSchema.safeParse("Asia/Nowhere").success).toBe(false)
  })

  it("labels zones with their offset at a moment", () => {
    expect(utcOffsetLabel("Asia/Yangon", JAN)).toBe("UTC+06:30")
    expect(utcOffsetLabel("UTC", JAN)).toBe("UTC")
    expect(utcOffsetLabel("America/New_York", JAN)).toBe("UTC−05:00")
    expect(utcOffsetLabel("America/New_York", JUL)).toBe("UTC−04:00")
    expect(timeZoneLabel("Asia/Yangon", JAN)).toBe("(UTC+06:30) Yangon")
    expect(timeZoneLabel("UTC")).toBe("UTC")
    expect(timeZoneCity("America/Argentina/Buenos_Aires")).toBe(
      "Argentina / Buenos Aires"
    )
  })

  it("uses today's names for renamed zones", () => {
    expect(currentZoneName("Asia/Rangoon")).toBe("Asia/Yangon")
    expect(currentZoneName("Asia/Calcutta")).toBe("Asia/Kolkata")
    expect(currentZoneName("Asia/Yangon")).toBe("Asia/Yangon")
  })

  it("treats zones with the same clock as the same", () => {
    expect(sameClock("Asia/Rangoon", "Asia/Yangon")).toBe(true)
    expect(sameClock("UTC", "Asia/Yangon")).toBe(false)
  })

  it("captions clock fields, with the local time when the device is elsewhere", () => {
    expect(zoneCaption("Asia/Yangon", { device: "Asia/Yangon", at: JAN })).toBe(
      "Times in (UTC+06:30) Yangon"
    )
    expect(
      zoneCaption("UTC", {
        device: "Asia/Yangon",
        at: "2026-01-15T03:27:00Z",
        locale: "en-US",
      })
    ).toBe("Workspace time, UTC · 9:57 AM for you")
    expect(zoneCaption("UTC", { device: "Asia/Yangon" })).toBe(
      "Workspace time, UTC"
    )
  })
})
