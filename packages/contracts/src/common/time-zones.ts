import { z } from "zod"

import { zoneOffsetMinutes } from "./dates.js"

/**
 * Time zones for the workspace setting (IANA names, e.g. "Asia/Yangon").
 * The workspace's zone decides clock times on every screen, which day an
 * entry or payment counts for, and document dates.
 */

/** Whether the JS runtime knows the zone. */
export function isTimeZone(tz: string): boolean {
  if (!tz || tz.length > 64) return false
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz })
    return true
  } catch {
    return false
  }
}

export const timeZoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(isTimeZone, "Unknown time zone")

/** Offered first in pickers, besides the device's own zone. */
export const TIME_ZONE_SUGGESTIONS = [
  "Asia/Yangon",
  "Asia/Bangkok",
  "Asia/Singapore",
  "Asia/Kolkata",
  "Asia/Tokyo",
  "Australia/Sydney",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "America/Los_Angeles",
  "UTC",
] as const

/** "UTC+06:30" (or "UTC" for zero) at `at`. */
export function utcOffsetLabel(tz: string, at: number | Date = Date.now()) {
  const m = zoneOffsetMinutes(tz, at)
  if (!m) return "UTC"
  const a = Math.abs(m)
  return `UTC${m < 0 ? "−" : "+"}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`
}

/** "Yangon" from "Asia/Yangon"; "Argentina / Buenos Aires" for deeper ones. */
export function timeZoneCity(tz: string) {
  const name = currentZoneName(tz)
  if (name === "UTC") return "UTC"
  const parts = name.split("/")
  return (parts.length > 1 ? parts.slice(1) : parts)
    .join(" / ")
    .replaceAll("_", " ")
}

/** "(UTC+06:30) Yangon": how pickers and captions name a zone. */
export function timeZoneLabel(tz: string, at: number | Date = Date.now()) {
  return tz === "UTC"
    ? "UTC"
    : `(${utcOffsetLabel(tz, at)}) ${timeZoneCity(tz)}`
}

/**
 * Old names browsers still report (ICU keeps them), and the names people
 * know today: Chrome in Myanmar says "Asia/Rangoon".
 */
const RENAMED: Record<string, string> = {
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Dacca": "Asia/Dhaka",
  "Asia/Thimbu": "Asia/Thimphu",
  "Asia/Ulan_Bator": "Asia/Ulaanbaatar",
  "Asia/Macao": "Asia/Macau",
  "Europe/Kiev": "Europe/Kyiv",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "America/Godthab": "America/Nuuk",
  "Pacific/Truk": "Pacific/Chuuk",
  "Pacific/Ponape": "Pacific/Pohnpei",
  "Pacific/Enderbury": "Pacific/Kanton",
  "Etc/UTC": "UTC",
  "Etc/GMT": "UTC",
}

/** Today's name for a zone ("Asia/Rangoon" → "Asia/Yangon"). */
export function currentZoneName(tz: string) {
  const name = RENAMED[tz]
  return name && isTimeZone(name) ? name : tz
}

/** The zone this device or browser is set to, or null when unknown. */
export function deviceTimeZone(): string | null {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
    return tz && isTimeZone(tz) ? currentZoneName(tz) : null
  } catch {
    return null
  }
}

/** Whether two zones show the same clock time now (Asia/Rangoon = Asia/Yangon). */
export function sameClock(
  a: string,
  b: string,
  at: number | Date = Date.now()
) {
  return zoneOffsetMinutes(a, at) === zoneOffsetMinutes(b, at)
}

/**
 * The line under clock-time fields: which zone they're in and, when this
 * device is elsewhere, what `at` is here. "Times in (UTC+06:30) Yangon", or
 * "Workspace time, UTC · 9:57 AM for you".
 */
export function zoneCaption(
  tz: string,
  opts: {
    at?: string | number | Date | null
    locale?: string
    device?: string | null
  } = {}
) {
  const device = opts.device === undefined ? deviceTimeZone() : opts.device
  const at = opts.at == null ? Date.now() : new Date(opts.at).getTime()
  if (!device || sameClock(device, tz, at))
    return `Times in ${timeZoneLabel(tz, at)}`
  const base = `Workspace time, ${timeZoneLabel(tz, at)}`
  if (opts.at == null) return base
  const here = new Intl.DateTimeFormat(opts.locale, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: device,
  }).format(at)
  return `${base} · ${here} for you`
}
