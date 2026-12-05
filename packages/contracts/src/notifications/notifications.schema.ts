import { z } from "zod"

import type { Permission } from "../iam/permissions.js"

/**
 * What can send a push to your phone, and who it goes to: members of the
 * workspace who hold `permission` (and haven't turned the type off), never
 * the member who did it. A type with `toOwner` goes only to the member the
 * thing belongs to (your own week); its `permission` is what you need to
 * have one at all.
 */
export const PUSH_TYPES = [
  {
    type: "quote.answered",
    label: "Quote accepted or declined",
    permission: "quote.read",
  },
  {
    type: "contract.signed",
    label: "Contract signed",
    permission: "contract.read",
  },
  {
    type: "payment.received",
    label: "Payment received or proof of payment sent",
    permission: "invoice.read",
  },
  {
    type: "timesheet.submitted",
    label: "Timesheet submitted for approval",
    permission: "time.approve",
  },
  {
    type: "portfolio.inquiry",
    label: "Someone asked to hire you",
    permission: "portfolio.manage",
  },
  {
    type: "portfolio.testimonial",
    label: "A client left a testimonial",
    permission: "portfolio.manage",
  },
  {
    type: "timesheet.reviewed",
    label: "Your timesheet approved or sent back",
    permission: "time.track",
    toOwner: true,
  },
] as const satisfies readonly {
  type: string
  label: string
  permission: Permission
  toOwner?: true
}[]

export const pushTypeSchema = z.enum([
  "quote.answered",
  "contract.signed",
  "payment.received",
  "timesheet.submitted",
  "timesheet.reviewed",
  "portfolio.inquiry",
  "portfolio.testimonial",
])
export type PushType = z.infer<typeof pushTypeSchema>

export const pushPlatformSchema = z.enum(["ios", "android"])

/** This phone's push token (from Expo), sent after sign-in. */
export const registerPushDeviceSchema = z.object({
  token: z.string().trim().min(1).max(255),
  platform: pushPlatformSchema,
  deviceName: z.string().trim().max(100).optional(),
  appVersion: z.string().trim().max(40).optional(),
})
export type RegisterPushDeviceInput = z.infer<typeof registerPushDeviceSchema>

export const notificationSettingSchema = z.object({
  type: pushTypeSchema,
  label: z.string(),
  enabled: z.boolean(),
})

/** Your push choices; they follow you on every phone and workspace. */
export const notificationSettingsSchema = z.object({
  items: z.array(notificationSettingSchema),
})
export type NotificationSettings = z.infer<typeof notificationSettingsSchema>

export const updateNotificationSettingSchema = z.object({
  type: pushTypeSchema,
  enabled: z.boolean(),
})
export type UpdateNotificationSettingInput = z.infer<
  typeof updateNotificationSettingSchema
>

// ── In-app inbox (ADR-0031) ─────────────────────────────

/**
 * One notification in your inbox. `type` is a push type, or a type newer
 * than this app knows (show it anyway). `workspace` is null for messages
 * from Billleaf itself.
 */
export const inboxNotificationSchema = z.object({
  id: z.string(),
  type: z.string(),
  title: z.string(),
  body: z.string(),
  /** What opens on tap, as in a push (`/invoice/:id`); null: nothing. */
  path: z.string().nullable(),
  workspace: z
    .object({ id: z.string(), slug: z.string(), name: z.string() })
    .nullable(),
  createdAt: z.iso.datetime(),
  readAt: z.iso.datetime().nullable(),
})
export type InboxNotification = z.infer<typeof inboxNotificationSchema>

export const inboxQuerySchema = z.object({
  /** `nextCursor` from the previous page. */
  cursor: z.string().max(100).optional(),
  unread: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})
export type InboxQuery = z.input<typeof inboxQuerySchema>

export const inboxPageSchema = z.object({
  items: z.array(inboxNotificationSchema),
  /** Null on the last page. */
  nextCursor: z.string().nullable(),
  unread: z.number().int(),
})
export type InboxPage = z.infer<typeof inboxPageSchema>

export const unreadCountSchema = z.object({ unread: z.number().int() })
export type UnreadCount = z.infer<typeof unreadCountSchema>
