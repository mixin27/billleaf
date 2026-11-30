import { sql } from "drizzle-orm"
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  primaryKey,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

import { id, timestamps } from "./_shared.js"
import { member, organization } from "./auth.js"
import { invoices } from "./invoices.js"
import { projects, tasks } from "./projects.js"

/** One import run (file → entries), for the import history and undo later. */
export const timeImportBatches = pgTable("time_import_batches", {
  id: id(),
  workspaceId: uuid()
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  source: text({ enum: ["clockify", "toggl", "harvest"] }).notNull(),
  filename: text().notNull(),
  /** Rows imported / skipped as already imported / skipped as invalid. */
  importedCount: integer().notNull().default(0),
  duplicateCount: integer().notNull().default(0),
  invalidCount: integer().notNull().default(0),
  createdByMemberId: uuid().references(() => member.id, {
    onDelete: "set null",
  }),
  /** Last undo: when, and how many entries it removed in total. */
  undoneAt: timestamp({ withTimezone: true }),
  removedCount: integer().notNull().default(0),
  ...timestamps,
})

export const timeEntries = pgTable(
  "time_entries",
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** Null = "no project" (allowed, like Clockify); invoicing needs one. */
    projectId: uuid().references(() => projects.id, { onDelete: "restrict" }),
    taskId: uuid().references(() => tasks.id, { onDelete: "set null" }),
    /** Null once the member leaves the workspace; their time is kept. */
    memberId: uuid().references(() => member.id, { onDelete: "set null" }),
    /** Name of the person who did the work, kept after they leave. */
    memberName: text().notNull().default(""),
    description: text(),
    /** Workspace-local date of startedAt (timesheet grouping). */
    entryDate: date({ mode: "string" }).notNull(),
    startedAt: timestamp({ withTimezone: true }).notNull(),
    /** Null while the timer runs. */
    endedAt: timestamp({ withTimezone: true }),
    durationSeconds: integer(),
    /**
     * False for entries logged as a date + duration (no clock times; they're
     * anchored at 12:00 UTC). The calendar shows those apart from the hours.
     */
    hasTimes: boolean().notNull().default(true),
    billable: boolean().notNull().default(true),
    /** Set when pulled into an invoice; released (null) if that draft is deleted. */
    invoiceId: uuid().references(() => invoices.id, { onDelete: "set null" }),
    /** Hourly rate the entry was invoiced at (kept so rate changes don't rewrite history). */
    billedRate: bigint({ mode: "number" }),
    /** Set for entries brought in by an import (e.g. from Clockify). */
    importBatchId: uuid().references(() => timeImportBatches.id, {
      onDelete: "set null",
    }),
    /** Fingerprint of the source row, so re-importing a file adds nothing twice. */
    externalHash: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("time_entries_external_hash_unique")
      .on(t.workspaceId, t.externalHash)
      .where(sql`${t.externalHash} is not null`),
    index().on(t.workspaceId, t.entryDate),
    index().on(t.projectId),
    index().on(t.memberId, t.entryDate),
    index().on(t.invoiceId),
    index().on(t.importBatchId),
    // One running timer per member.
    uniqueIndex("time_entries_one_running_per_member")
      .on(t.memberId)
      .where(sql`${t.endedAt} is null`),
  ]
)

/** Workspace-wide labels for time entries (Clockify-style tags). */
export const tags = pgTable(
  "tags",
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text().notNull(),
    /** One of the UI's tag colour names (e.g. "green"); null = neutral. */
    color: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("tags_workspace_name_unique").on(
      t.workspaceId,
      sql`lower(${t.name})`
    ),
  ]
)

export const timeEntryTags = pgTable(
  "time_entry_tags",
  {
    entryId: uuid()
      .notNull()
      .references(() => timeEntries.id, { onDelete: "cascade" }),
    tagId: uuid()
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.entryId, t.tagId] }), index().on(t.tagId)]
)

/**
 * A member's week sent for approval (Team plan, when the workspace turns
 * approvals on). No row = open. `submitted` and `approved` lock that
 * member's entries dated in the week; `rejected` reopens it with a note.
 */
export const timesheetApprovals = pgTable(
  "timesheet_approvals",
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    memberId: uuid()
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    /** Monday of the week (workspace-local dates, like `entry_date`). */
    weekStart: date({ mode: "string" }).notNull(),
    status: text({ enum: ["submitted", "approved", "rejected"] }).notNull(),
    /** Total and billable seconds when submitted (for the approvals list). */
    totalSeconds: integer().notNull().default(0),
    billableSeconds: integer().notNull().default(0),
    submittedAt: timestamp({ withTimezone: true }).notNull(),
    reviewedAt: timestamp({ withTimezone: true }),
    reviewedByMemberId: uuid().references(() => member.id, {
      onDelete: "set null",
    }),
    /** Reviewer's note: required when rejecting. */
    note: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("timesheet_approvals_member_week_unique").on(
      t.workspaceId,
      t.memberId,
      t.weekStart
    ),
    index().on(t.workspaceId, t.status),
  ]
)

/**
 * A member's pinned entry ("favourite"): what to start in one click.
 * Ordered by `position`; private to the member.
 */
export const timeFavorites = pgTable(
  "time_favorites",
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    memberId: uuid()
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    description: text(),
    projectId: uuid().references(() => projects.id, { onDelete: "cascade" }),
    taskId: uuid().references(() => tasks.id, { onDelete: "set null" }),
    tagIds: uuid().array().notNull().default([]),
    /** Null = follow the project's billing. */
    billable: boolean(),
    position: integer().notNull().default(0),
    ...timestamps,
  },
  (t) => [index().on(t.workspaceId, t.memberId, t.position)]
)
