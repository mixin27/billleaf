import { index, integer, pgTable, text, uuid } from "drizzle-orm/pg-core"

import { id, timestamps } from "./_shared.js"
import { member, organization } from "./auth.js"
import { cashbooks } from "./cashbook.js"
import { files } from "./files.js"

/**
 * One AI receipt scan (ADR-0028): counts toward the plan's monthly limit,
 * logs the cost (model, tokens, time), and marks the file as a scan so an
 * unattached one is removed after a day.
 */
export const receiptScans = pgTable(
  "receipt_scans",
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    memberId: uuid().references(() => member.id, { onDelete: "set null" }),
    /** What the scan was for. */
    target: text({ enum: ["expense", "cashbook"] }).notNull(),
    bookId: uuid().references(() => cashbooks.id, { onDelete: "set null" }),
    fileId: uuid().references(() => files.id, { onDelete: "set null" }),
    status: text({ enum: ["succeeded", "failed"] }).notNull(),
    /** Why it failed (for support; never shown verbatim). */
    error: text(),
    model: text(),
    inputTokens: integer(),
    outputTokens: integer(),
    durationMs: integer(),
    ...timestamps,
  },
  (t) => [index().on(t.workspaceId, t.createdAt), index().on(t.fileId)]
)
