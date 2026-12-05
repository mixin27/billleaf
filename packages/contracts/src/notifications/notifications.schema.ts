import { z } from "zod"

import type { Permission } from "../iam/permissions.js"

/**
 * What can send a push to your phone, and who it goes to.
 *
 * Workspace types go to members of the workspace who hold `permission` (and
 * haven't turned the type off), never the member who did it. A type with
 * `toOwner` goes only to the member the thing belongs to (your own week);
 * its `permission` is what you need to have one at all.
 *
 * Platform types (`platform.*`) are messages from Billleaf itself, sent from
 * the admin portal (ADR-0031). `switchable: false` can't be turned off
 * (service announcements); `defaultEnabled: false` needs an explicit yes
 * (product news, Apple guideline 4.5.4).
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
  {
    type: "platform.news",
    label: "News from Billleaf",
    description: "New features and tips, now and then.",
    defaultEnabled: false,
  },
  {
    type: "platform.announcement",
    label: "Service announcements",
    description: "Planned maintenance and outages. Always on.",
    switchable: false,
  },
] as const satisfies readonly {
  type: string
  label: string
  description?: string
  permission?: Permission
  toOwner?: true
  /** Off until turned on. Default: on. */
  defaultEnabled?: false
  /** Can't be turned off. Default: switchable. */
  switchable?: false
}[]

type PushTypeEntry = (typeof PUSH_TYPES)[number]
export type PushType = PushTypeEntry["type"]
/** Types about something in a workspace (they need a permission). */
export type WorkspacePushType = Extract<
  PushTypeEntry,
  { permission: string }
>["type"]
/** Messages from Billleaf itself (no workspace). */
export type PlatformPushType = Exclude<PushType, WorkspacePushType>

export const pushTypeSchema = z.enum(
  PUSH_TYPES.map((t) => t.type) as [PushType, ...PushType[]]
)

/** A type's entry in `PUSH_TYPES`. */
export function pushTypeInfo(type: string) {
  return PUSH_TYPES.find((t) => t.type === type) as
    | (PushTypeEntry & {
        permission?: string
        description?: string
        defaultEnabled?: false
        switchable?: false
      })
    | undefined
}

/** On for a user, given their saved choice (none: the type's default). */
export function pushTypeEnabled(type: PushType, saved: boolean | undefined) {
  const info = pushTypeInfo(type)
  if (info?.switchable === false) return true
  return saved ?? info?.defaultEnabled !== false
}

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
  /** A line under the label (platform types). */
  description: z.string().nullable().optional(),
  enabled: z.boolean(),
})

/**
 * Your push choices; they follow you on every phone and workspace. Types
 * that can't be turned off (service announcements) aren't listed.
 */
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
