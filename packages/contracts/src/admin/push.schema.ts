import { z } from "zod"

import { pageQuerySchema, paged } from "../common/pagination.js"
import { pushPlatformSchema } from "../notifications/notifications.schema.js"

/**
 * Push notifications in the admin portal (`/v1/admin/push`): delivery
 * health, the delivery log, a user's phones, and a test push (ADR-0031).
 */

export const PUSH_DELIVERY_STATUSES = [
  "accepted",
  "delivered",
  "refused",
  "gone",
  "failed",
] as const
export const pushDeliveryStatusSchema = z.enum(PUSH_DELIVERY_STATUSES)
export type PushDeliveryStatus = z.infer<typeof pushDeliveryStatusSchema>

export const PUSH_DELIVERY_SOURCES = [
  "activity",
  "silent",
  "test",
  "announcement",
] as const
export const pushDeliverySourceSchema = z.enum(PUSH_DELIVERY_SOURCES)
export type PushDeliverySource = z.infer<typeof pushDeliverySourceSchema>

const statusCounts = z.object({
  accepted: z.number().int(),
  delivered: z.number().int(),
  refused: z.number().int(),
  gone: z.number().int(),
  failed: z.number().int(),
})

export const adminPushHealthQuerySchema = z.object({
  days: z.coerce
    .number()
    .int()
    .refine((d) => d === 7 || d === 30, "Use 7 or 30")
    .default(7),
  /** Count silent pushes (timer sync) too. */
  silent: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
})
export type AdminPushHealthQuery = z.input<typeof adminPushHealthQuerySchema>

export const adminPushHealthSchema = z.object({
  days: z.number().int(),
  totals: statusCounts.extend({ total: z.number().int() }),
  byPlatform: z.array(
    statusCounts.extend({
      platform: pushPlatformSchema.nullable(),
      total: z.number().int(),
    })
  ),
  /** One entry per day, oldest first, days without pushes included. */
  byDay: z.array(
    statusCounts.extend({ day: z.iso.date(), total: z.number().int() })
  ),
  errors: z.array(
    z.object({
      error: z.string(),
      count: z.number().int(),
      lastAt: z.iso.datetime(),
    })
  ),
  devices: z.array(
    z.object({
      platform: pushPlatformSchema,
      appVersion: z.string().nullable(),
      count: z.number().int(),
    })
  ),
})
export type AdminPushHealth = z.infer<typeof adminPushHealthSchema>

export const adminPushDeliveryQuerySchema = pageQuerySchema.extend({
  status: pushDeliveryStatusSchema.optional(),
  platform: pushPlatformSchema.optional(),
  source: pushDeliverySourceSchema.optional(),
  /** A user's email, or part of it. */
  user: z.string().trim().max(200).optional(),
})
export type AdminPushDeliveryQuery = z.input<
  typeof adminPushDeliveryQuerySchema
>

export const adminPushDeliverySchema = z.object({
  id: z.string(),
  createdAt: z.iso.datetime(),
  receiptAt: z.iso.datetime().nullable(),
  user: z
    .object({ id: z.string(), name: z.string(), email: z.string() })
    .nullable(),
  deviceId: z.string().nullable(),
  platform: pushPlatformSchema.nullable(),
  source: pushDeliverySourceSchema,
  pushType: z.string().nullable(),
  status: pushDeliveryStatusSchema,
  error: z.string().nullable(),
  message: z.string().nullable(),
})
export type AdminPushDelivery = z.infer<typeof adminPushDeliverySchema>
export const adminPushDeliveryListSchema = paged(adminPushDeliverySchema)

export const adminPushDeviceSchema = z.object({
  id: z.string(),
  platform: pushPlatformSchema,
  deviceName: z.string().nullable(),
  appVersion: z.string().nullable(),
  createdAt: z.iso.datetime(),
  lastSeenAt: z.iso.datetime(),
  lastDelivery: z
    .object({
      status: pushDeliveryStatusSchema,
      error: z.string().nullable(),
      createdAt: z.iso.datetime(),
    })
    .nullable(),
})
export type AdminPushDevice = z.infer<typeof adminPushDeviceSchema>
export const adminPushDeviceListSchema = z.object({
  items: z.array(adminPushDeviceSchema),
})

/** What Expo said to a test push, straight away. */
export const adminPushTestResultSchema = z.object({
  status: z.enum(["accepted", "gone", "refused"]),
  ticketId: z.string().nullable(),
  error: z.string().nullable(),
})
export type AdminPushTestResult = z.infer<typeof adminPushTestResultSchema>
