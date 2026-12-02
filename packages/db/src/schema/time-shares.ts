import {
  boolean,
  date,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"

import { id, timestamps } from "./_shared.js"
import { member, organization } from "./auth.js"
import { clients } from "./clients.js"

/**
 * A time report shared by link (ADR-0026): who it's about, which dates,
 * and what the reader sees. The link is a read-only capability; revoking
 * or expiring it ends it at once.
 */
export const timeShares = pgTable(
  "time_shares",
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    createdBy: uuid().references(() => member.id, { onDelete: "set null" }),
    name: text().notNull(),
    /** 32 random bytes, base64url; kept so the link can be copied again. */
    token: text().notNull().unique(),
    /** Only this client's projects (null = any). */
    clientId: uuid().references(() => clients.id, { onDelete: "cascade" }),
    /** Only these projects (empty = all of the client's, or all). */
    projectIds: uuid().array().notNull().default([]),
    period: text({
      enum: ["this_week", "last_week", "this_month", "last_month", "custom"],
    }).notNull(),
    /** For `custom`. */
    fromDate: date({ mode: "string" }),
    toDate: date({ mode: "string" }),
    billableOnly: boolean().notNull().default(false),
    showAmounts: boolean().notNull().default(false),
    showMembers: boolean().notNull().default(false),
    expiresAt: timestamp({ withTimezone: true }),
    revokedAt: timestamp({ withTimezone: true }),
    lastViewedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [index().on(t.workspaceId)]
)
