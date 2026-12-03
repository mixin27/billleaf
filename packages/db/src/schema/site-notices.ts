import {
  boolean,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"

import { id, timestamps } from "./_shared.js"
import { user } from "./auth.js"

/**
 * A banner Billleaf staff show everyone (web, portal, mobile): planned
 * maintenance, an incident, or news. Platform level (no workspace).
 */
export const siteNotices = pgTable("site_notices", {
  id: id(),
  kind: text({ enum: ["info", "maintenance", "incident"] }).notNull(),
  title: text().notNull(),
  body: text(),
  /** "Details" link (often the status page). */
  linkUrl: text(),
  /** When what it's about happens (a maintenance window), if it has a time. */
  startsAt: timestamp({ withTimezone: true }),
  /** The banner disappears then (empty: until ended by hand). */
  endsAt: timestamp({ withTimezone: true }),
  /** The banner appears then. */
  showFrom: timestamp({ withTimezone: true }).notNull().defaultNow(),
  dismissible: boolean().notNull().default(true),
  createdByUserId: uuid().references(() => user.id, { onDelete: "set null" }),
  ...timestamps,
})

/** Platform-wide switches, one row per key (e.g. `maintenance`). */
export const platformSettings = pgTable("platform_settings", {
  key: text().primaryKey(),
  value: jsonb().notNull(),
  updatedByUserId: uuid().references(() => user.id, { onDelete: "set null" }),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
})
