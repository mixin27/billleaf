import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core"

import { id, timestamps } from "./_shared.js"
import { user } from "./auth.js"

/** Who a broadcast goes to (see `broadcastAudienceSchema` in contracts). */
export type BroadcastAudience =
  | { type: "all" }
  | { type: "owners" }
  | { type: "plan"; plan: "free" | "pro" | "team" }
  | { type: "workspaces"; slugs: string[] }
  | { type: "emails"; emails: string[] }

/**
 * An email or push Billleaf staff send to users from the admin portal. Platform
 * level (no workspace). `announcement`: service, policy and outage news,
 * to anyone chosen. `marketing`: product news, only to users who opted in
 * (`user.marketing_emails`), always with an unsubscribe link.
 */
export const broadcasts = pgTable("broadcasts", {
  id: id(),
  kind: text({ enum: ["announcement", "marketing"] }).notNull(),
  /**
   * `push` (ADR-0031): `subject` is the title, `bodyMd` the plain text,
   * `pushPath` what it opens; it goes to the inbox and to phones.
   */
  channel: text({ enum: ["email", "push"] })
    .notNull()
    .default("email"),
  pushPath: text(),
  subject: text().notNull(),
  preheader: text(),
  bodyMd: text().notNull(),
  ctaLabel: text(),
  ctaUrl: text(),
  audience: jsonb().$type<BroadcastAudience>().notNull(),
  /** draft → scheduled → sending → sent; cancelled stops a send. */
  status: text({
    enum: ["draft", "scheduled", "sending", "sent", "cancelled"],
  })
    .notNull()
    .default("draft"),
  scheduledAt: timestamp({ withTimezone: true }),
  startedAt: timestamp({ withTimezone: true }),
  sentAt: timestamp({ withTimezone: true }),
  createdByUserId: uuid().references(() => user.id, { onDelete: "set null" }),
  ...timestamps,
})

/**
 * One row per user a broadcast goes to. Unique per user, so planning or
 * retrying twice never sends twice.
 */
export const broadcastRecipients = pgTable(
  "broadcast_recipients",
  {
    id: id(),
    broadcastId: uuid()
      .notNull()
      .references(() => broadcasts.id, { onDelete: "cascade" }),
    userId: uuid().references(() => user.id, { onDelete: "set null" }),
    /** Kept so the log still reads after the account is deleted. */
    email: text().notNull(),
    status: text({ enum: ["queued", "sent", "failed", "skipped"] })
      .notNull()
      .default("queued"),
    attempts: integer().notNull().default(0),
    error: text(),
    sentAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    unique().on(t.broadcastId, t.userId),
    index().on(t.broadcastId, t.status),
  ]
)
