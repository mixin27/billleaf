import { z } from "zod"

import { publicFeaturesSchema } from "../features/flags.js"

/**
 * Banners Billleaf staff show everyone (web app, client portal, marketing
 * site, mobile), and maintenance mode. Managed at `/v1/admin/notices` and
 * `/v1/admin/maintenance`; read by anyone at `/v1/public/status`.
 */
export const NOTICE_KINDS = {
  info: { label: "News", description: "Something worth knowing." },
  maintenance: {
    label: "Maintenance",
    description: "Planned work, usually with a time window.",
  },
  incident: {
    label: "Incident",
    description: "Something is broken right now. Can't be dismissed.",
  },
} as const
export const noticeKindSchema = z.enum(["info", "maintenance", "incident"])
export type NoticeKind = z.infer<typeof noticeKindSchema>

const httpUrl = z.url({ protocol: /^https?$/ }).max(2000)

export const saveNoticeSchema = z
  .object({
    kind: noticeKindSchema,
    title: z.string().trim().min(1, "Add a title").max(140),
    body: z.string().trim().max(500).nullish(),
    linkUrl: httpUrl.nullish(),
    /** When the maintenance (or whatever it's about) starts. */
    startsAt: z.iso.datetime().nullish(),
    /** The banner hides then. Empty: shown until ended. */
    endsAt: z.iso.datetime().nullish(),
    /** The banner shows from then. Empty: now. */
    showFrom: z.iso.datetime().nullish(),
    /** Default true. Incidents are never dismissible. */
    dismissible: z.boolean().optional(),
    /**
     * New maintenance and incident notices only: also send it as a push
     * announcement to everyone (inbox and phones, ADR-0031), when the
     * banner starts showing.
     */
    alsoPush: z.boolean().optional(),
  })
  .refine(
    (n) =>
      !n.endsAt || !n.showFrom || new Date(n.endsAt) > new Date(n.showFrom),
    {
      message: "The end must be after the banner starts showing",
      path: ["endsAt"],
    }
  )
export type SaveNoticeInput = z.input<typeof saveNoticeSchema>

/** What everyone sees. */
export const publicNoticeSchema = z.object({
  id: z.string(),
  kind: noticeKindSchema,
  title: z.string(),
  body: z.string().nullable(),
  linkUrl: z.string().nullable(),
  startsAt: z.iso.datetime().nullable(),
  endsAt: z.iso.datetime().nullable(),
  dismissible: z.boolean(),
})
export type PublicNotice = z.infer<typeof publicNoticeSchema>

export const noticeStateSchema = z.enum(["upcoming", "showing", "ended"])
export type NoticeState = z.infer<typeof noticeStateSchema>

/** The admin view. */
export const noticeSchema = publicNoticeSchema.extend({
  showFrom: z.iso.datetime(),
  state: noticeStateSchema,
  createdBy: z.object({ name: z.string(), email: z.string() }).nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type Notice = z.infer<typeof noticeSchema>
export const noticeListSchema = z.object({ items: z.array(noticeSchema) })
export type NoticeList = z.infer<typeof noticeListSchema>

// ── Maintenance mode ─────────────────────────────────────────────────────

export const maintenanceSchema = z.object({
  /** On: the API answers 503 `maintenance` to everyone but platform admins. */
  on: z.boolean(),
  message: z.string().nullable(),
  /** When we expect to be back (shown to users). */
  until: z.iso.datetime().nullable(),
})
export type Maintenance = z.infer<typeof maintenanceSchema>

export const setMaintenanceSchema = z.object({
  on: z.boolean(),
  message: z.string().trim().max(300).nullish(),
  until: z.iso.datetime().nullish(),
})
export type SetMaintenanceInput = z.input<typeof setMaintenanceSchema>

/** The 503 body while maintenance mode is on. */
export const MAINTENANCE_ERROR_CODE = "maintenance"

/** `GET /v1/public/status`: current notices and maintenance mode. */
export const publicStatusSchema = z.object({
  notices: z.array(publicNoticeSchema),
  maintenance: maintenanceSchema,
  /** The hosted status page, when there is one. */
  statusUrl: z.string().nullable(),
  /** Features open to everyone (ADR-0030), for the pricing page. */
  features: publicFeaturesSchema,
})
export type PublicStatus = z.infer<typeof publicStatusSchema>
