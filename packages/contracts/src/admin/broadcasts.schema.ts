import { z } from "zod"

import { planKeySchema } from "../billing/plans.js"

/**
 * Emails Billleaf staff send to users from the admin portal
 * (`/v1/admin/broadcasts`).
 *
 * - `announcement`: service, policy and outage news. Can go to anyone.
 * - `marketing`: product news and tips. Only to users who opted in, always
 *   with a one-click unsubscribe.
 */
export const BROADCAST_KINDS = {
  announcement: {
    label: "Announcement",
    description:
      "Service, policy or outage news. Goes to everyone in the audience.",
  },
  marketing: {
    label: "Product news",
    description:
      "Marketing. Only users who opted in get it, with an unsubscribe link.",
  },
} as const
export const broadcastKindSchema = z.enum(["announcement", "marketing"])
export type BroadcastKind = z.infer<typeof broadcastKindSchema>

export const broadcastStatusSchema = z.enum([
  "draft",
  "scheduled",
  "sending",
  "sent",
  "cancelled",
])
export type BroadcastStatus = z.infer<typeof broadcastStatusSchema>

/** At most this many pasted addresses per email. */
export const BROADCAST_MAX_EMAILS = 1000

export const broadcastAudienceSchema = z.discriminatedUnion("type", [
  /** Every user with a verified email. */
  z.object({ type: z.literal("all") }),
  /** Owners of any workspace. */
  z.object({ type: z.literal("owners") }),
  /** Owners of workspaces on this plan. */
  z.object({ type: z.literal("plan"), plan: planKeySchema }),
  /** These users (existing accounts only). */
  z.object({
    type: z.literal("emails"),
    emails: z
      .array(z.email().trim().toLowerCase())
      .min(1, "Add at least one email")
      .max(BROADCAST_MAX_EMAILS),
  }),
])
export type BroadcastAudience = z.infer<typeof broadcastAudienceSchema>

const httpsUrl = z
  .url({ protocol: /^https?$/ })
  .max(2000)
  .describe("http(s) link")

/** The email itself, as written in the editor. */
export const broadcastContentSchema = z.object({
  kind: broadcastKindSchema,
  subject: z.string().trim().min(1, "Add a subject").max(150),
  /** Preview text shown after the subject in most inboxes. */
  preheader: z.string().trim().max(150).nullish(),
  /** Markdown. Raw HTML is shown as text. */
  bodyMd: z.string().trim().min(1, "Write the email").max(20_000),
  ctaLabel: z.string().trim().max(40).nullish(),
  ctaUrl: httpsUrl.nullish(),
})

export const saveBroadcastSchema = broadcastContentSchema
  .extend({ audience: broadcastAudienceSchema })
  .refine((b) => !b.ctaLabel === !b.ctaUrl, {
    message: "A button needs both a label and a link",
    path: ["ctaUrl"],
  })
export type SaveBroadcastInput = z.input<typeof saveBroadcastSchema>

export const broadcastCountsSchema = z.object({
  total: z.number().int(),
  queued: z.number().int(),
  sent: z.number().int(),
  failed: z.number().int(),
  skipped: z.number().int(),
})
export type BroadcastCounts = z.infer<typeof broadcastCountsSchema>

export const broadcastSchema = z.object({
  id: z.string(),
  kind: broadcastKindSchema,
  subject: z.string(),
  preheader: z.string().nullable(),
  bodyMd: z.string(),
  ctaLabel: z.string().nullable(),
  ctaUrl: z.string().nullable(),
  audience: broadcastAudienceSchema,
  status: broadcastStatusSchema,
  scheduledAt: z.iso.datetime().nullable(),
  startedAt: z.iso.datetime().nullable(),
  sentAt: z.iso.datetime().nullable(),
  createdBy: z.object({ name: z.string(), email: z.string() }).nullable(),
  counts: broadcastCountsSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type Broadcast = z.infer<typeof broadcastSchema>

export const broadcastListSchema = z.object({ items: z.array(broadcastSchema) })
export type BroadcastList = z.infer<typeof broadcastListSchema>

/** How many users an audience reaches now, for the editor. */
export const broadcastAudienceCountQuerySchema = z.object({
  kind: broadcastKindSchema,
  audience: broadcastAudienceSchema,
})
export type BroadcastAudienceCountQuery = z.input<
  typeof broadcastAudienceCountQuerySchema
>
export const broadcastAudienceCountSchema = z.object({
  count: z.number().int(),
  /** Pasted addresses with no Billleaf account. */
  unknownEmails: z.array(z.string()),
  /** Pasted users left out (not opted in, unverified or banned). */
  excludedEmails: z.array(z.string()),
})
export type BroadcastAudienceCount = z.infer<
  typeof broadcastAudienceCountSchema
>

/** The email as recipients will see it. */
export const broadcastPreviewSchema = z.object({
  subject: z.string(),
  html: z.string(),
  text: z.string(),
})
export type BroadcastPreview = z.infer<typeof broadcastPreviewSchema>

export const sendBroadcastSchema = z.object({
  /** Send at this time; empty sends now. */
  scheduledAt: z.iso.datetime().nullish(),
})
export type SendBroadcastInput = z.input<typeof sendBroadcastSchema>

export const broadcastRecipientStatusSchema = z.enum([
  "queued",
  "sent",
  "failed",
  "skipped",
])
export const broadcastRecipientsQuerySchema = z.object({
  status: broadcastRecipientStatusSchema.optional(),
})
export type BroadcastRecipientsQuery = z.input<
  typeof broadcastRecipientsQuerySchema
>
export const broadcastRecipientSchema = z.object({
  id: z.string(),
  email: z.string(),
  status: broadcastRecipientStatusSchema,
  error: z.string().nullable(),
  sentAt: z.iso.datetime().nullable(),
})
export const broadcastRecipientListSchema = z.object({
  /** The latest 200 (failed first when unfiltered). */
  items: z.array(broadcastRecipientSchema),
})
export type BroadcastRecipientList = z.infer<
  typeof broadcastRecipientListSchema
>

// ── Users' own email preferences ─────────────────────────────────────────

export const emailPreferencesSchema = z.object({
  /** Product news and tips from Billleaf. */
  marketing: z.boolean(),
})
export type EmailPreferences = z.infer<typeof emailPreferencesSchema>

/** One-click unsubscribe (`/unsubscribe?token=…`, List-Unsubscribe). */
export const unsubscribeQuerySchema = z.object({
  token: z.string().min(10).max(200),
})
export const unsubscribeResultSchema = z.object({
  /** The address, partly hidden (a***@example.com). */
  email: z.string(),
  marketing: z.boolean(),
})
export type UnsubscribeResult = z.infer<typeof unsubscribeResultSchema>
