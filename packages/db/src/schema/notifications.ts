import { desc, sql } from "drizzle-orm"
import {
  boolean,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"

import { id } from "./_shared.js"
import { organization, user } from "./auth.js"

/**
 * Phones that get push notifications: one row per Expo push token, bound
 * to whoever signed in on it last. Tokens Expo reports as gone are deleted.
 */
export const pushDevices = pgTable(
  "push_devices",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    token: text().notNull().unique(),
    platform: text({ enum: ["ios", "android"] }).notNull(),
    deviceName: text(),
    appVersion: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.userId)]
)

/**
 * Push types a user turned off or on; no row means on. Per user, so the
 * choice follows them across phones and workspaces.
 */
export const notificationSettings = pgTable(
  "notification_settings",
  {
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    type: text().notNull(),
    enabled: boolean().notNull(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [primaryKey({ columns: [t.userId, t.type] })]
)

/**
 * Every push handed to Expo, and what became of it (ADR-0031): accepted
 * with a ticket, refused, or the app gone; later, the receipt marks it
 * delivered or failed. Kept 30 days, for Admin → Notifications.
 */
export const pushDeliveries = pgTable(
  "push_deliveries",
  {
    id: id(),
    userId: uuid().references(() => user.id, { onDelete: "set null" }),
    deviceId: uuid().references(() => pushDevices.id, {
      onDelete: "set null",
    }),
    platform: text({ enum: ["ios", "android"] }),
    /** activity: a business event; silent: data only; test: from admin. */
    source: text({
      enum: ["activity", "silent", "test", "announcement"],
    }).notNull(),
    pushType: text(),
    broadcastId: uuid(),
    /** Expo's ticket, to match the receipt. */
    ticketId: text(),
    status: text({
      enum: ["accepted", "delivered", "refused", "gone", "failed"],
    }).notNull(),
    error: text(),
    message: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    receiptAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index().on(t.createdAt),
    index().on(t.userId, t.createdAt),
    index().on(t.ticketId),
  ]
)

/**
 * The in-app inbox (ADR-0031): one row per person per notification,
 * whether or not a push went out. `workspaceId` is null for messages
 * from Billleaf itself. Kept 90 days.
 */
export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    workspaceId: uuid().references(() => organization.id, {
      onDelete: "cascade",
    }),
    type: text().notNull(),
    title: text().notNull(),
    body: text().notNull(),
    /** What opens on tap, as in a push (`/invoice/:id`); null: nothing. */
    path: text(),
    broadcastId: uuid(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index("notifications_user_id_created_at_idx").on(
      t.userId,
      desc(t.createdAt)
    ),
    index("notifications_unread_idx")
      .on(t.userId)
      .where(sql`${t.readAt} is null`),
    index().on(t.createdAt),
  ]
)
