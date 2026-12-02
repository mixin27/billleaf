import { z } from "zod"

import { addDays, weekStart } from "../common/dates.js"

/**
 * Time reports shared by link, and the same report in the client portal
 * (ADR-0026). The reader never sees costs, profit or invoices; amounts
 * and who tracked the time only when the sharer says so.
 */
export const TIME_SHARE_PERIODS = [
  "this_week",
  "last_week",
  "this_month",
  "last_month",
  "custom",
] as const
export type TimeSharePeriod = (typeof TIME_SHARE_PERIODS)[number]

export const TIME_SHARE_PERIOD_LABELS: Record<TimeSharePeriod, string> = {
  this_week: "This week",
  last_week: "Last week",
  this_month: "This month",
  last_month: "Last month",
  custom: "Fixed dates",
}

const lastDayOfMonth = (iso: string) => {
  const [y, m] = iso.split("-").map(Number)
  return new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10)
}

/**
 * The dates a shared report covers today (`today` in the workspace's time
 * zone). Weeks start on Monday; periods are whole weeks or months.
 */
export function timeShareRange(
  period: TimeSharePeriod,
  today: string,
  custom: { from?: string | null; to?: string | null } = {}
): { from: string; to: string } {
  switch (period) {
    case "this_week": {
      const from = weekStart(today)
      return { from, to: addDays(from, 6) }
    }
    case "last_week": {
      const from = addDays(weekStart(today), -7)
      return { from, to: addDays(from, 6) }
    }
    case "this_month": {
      const from = `${today.slice(0, 7)}-01`
      return { from, to: lastDayOfMonth(from) }
    }
    case "last_month": {
      const prev = addDays(`${today.slice(0, 7)}-01`, -1)
      return { from: `${prev.slice(0, 7)}-01`, to: prev }
    }
    case "custom":
      return { from: custom.from ?? today, to: custom.to ?? today }
  }
}

const shareFields = {
  name: z.string().trim().min(1, "Give the link a name").max(80),
  /** Only this client's time (null = any client). */
  clientId: z.uuid().nullable().default(null),
  /** Only these projects (empty = all of them). */
  projectIds: z.array(z.uuid()).max(50).default([]),
  /** Relative periods move with the calendar, so a link stays current. */
  period: z.enum(TIME_SHARE_PERIODS),
  from: z.iso.date().nullish(),
  to: z.iso.date().nullish(),
  billableOnly: z.boolean().default(false),
  showAmounts: z.boolean().default(false),
  showMembers: z.boolean().default(false),
  /** After this the link stops working (null = never). */
  expiresAt: z.iso.datetime({ offset: true }).nullish(),
}

const customDates = (v: {
  period?: TimeSharePeriod
  from?: string | null
  to?: string | null
}) =>
  v.period !== "custom" ||
  Boolean(
    v.from &&
    v.to &&
    v.from <= v.to &&
    Date.parse(v.to) - Date.parse(v.from) <= 366 * 86_400_000
  )
const customMessage = {
  message: "Fixed dates need a start and an end, at most a year apart",
  path: ["to"],
}

export const createTimeShareSchema = z
  .object(shareFields)
  .refine(customDates, customMessage)
export type CreateTimeShareInput = z.input<typeof createTimeShareSchema>

export const updateTimeShareSchema = z
  .object({
    ...shareFields,
    name: shareFields.name,
    clientId: z.uuid().nullable(),
    projectIds: z.array(z.uuid()).max(50),
    billableOnly: z.boolean(),
    showAmounts: z.boolean(),
    showMembers: z.boolean(),
  })
  .partial()
  .refine(customDates, customMessage)
export type UpdateTimeShareInput = z.input<typeof updateTimeShareSchema>

export const timeShareSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** The page to send: anyone with it can read the report. */
  url: z.string(),
  clientId: z.string().nullable(),
  clientName: z.string().nullable(),
  projectIds: z.array(z.string()),
  period: z.enum(TIME_SHARE_PERIODS),
  from: z.iso.date().nullable(),
  to: z.iso.date().nullable(),
  billableOnly: z.boolean(),
  showAmounts: z.boolean(),
  showMembers: z.boolean(),
  expiresAt: z.iso.datetime().nullable(),
  revokedAt: z.iso.datetime().nullable(),
  lastViewedAt: z.iso.datetime().nullable(),
  status: z.enum(["active", "expired", "revoked"]),
  createdAt: z.iso.datetime(),
})
export type TimeShare = z.infer<typeof timeShareSchema>

export const timeShareListSchema = z.object({
  items: z.array(timeShareSchema),
})

const amount = z.object({
  currency: z.string(),
  /** Minor units. */
  amount: z.number().int(),
})

/** A shared report as its reader sees it (a link, or the portal). */
export const sharedTimeReportSchema = z.object({
  workspace: z.object({
    name: z.string(),
    brandColor: z.string().nullable(),
  }),
  title: z.string(),
  clientName: z.string().nullable(),
  period: z.enum(TIME_SHARE_PERIODS),
  from: z.iso.date(),
  to: z.iso.date(),
  locale: z.string(),
  showAmounts: z.boolean(),
  showMembers: z.boolean(),
  totalSeconds: z.number().int(),
  billableSeconds: z.number().int(),
  /** Empty unless amounts are shown. */
  amounts: z.array(amount),
  byProject: z.array(
    z.object({
      label: z.string(),
      clientName: z.string().nullable(),
      seconds: z.number().int(),
      amounts: z.array(amount),
    })
  ),
  byDay: z.array(z.object({ date: z.iso.date(), seconds: z.number().int() })),
  entries: z.object({
    items: z.array(
      z.object({
        id: z.string(),
        date: z.iso.date(),
        /** "09:30" in the workspace's time zone; null for logged durations. */
        start: z.string().nullable(),
        end: z.string().nullable(),
        seconds: z.number().int(),
        project: z.string().nullable(),
        task: z.string().nullable(),
        description: z.string().nullable(),
        tags: z.array(z.string()),
        billable: z.boolean(),
        /** Null unless members are shown. */
        member: z.string().nullable(),
      })
    ),
    total: z.number().int(),
    page: z.number().int(),
    pageSize: z.number().int(),
  }),
})
export type SharedTimeReport = z.infer<typeof sharedTimeReportSchema>

export const sharedTimeReportQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
})

/** The portal's Time tab: a month at a time. */
export const portalTimeQuerySchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "A month like 2026-12")
    .optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
})
