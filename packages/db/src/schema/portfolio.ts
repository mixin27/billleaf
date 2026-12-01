import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

import { id, timestamps } from "./_shared.js"
import { organization } from "./auth.js"
import { projects } from "./projects.js"

/**
 * A workspace's public portfolio (docs/product/portfolio.md, ADR-0021):
 * the page settings, its services and selected work, and the daily
 * snapshot the public page is built from. The public page never reads the
 * business tables directly.
 */
export const portfolioPages = pgTable(
  "portfolio_pages",
  {
    workspaceId: uuid()
      .primaryKey()
      .references(() => organization.id, { onDelete: "cascade" }),
    /**
     * billleaf.com/p/<handle>. Unique across Billleaf (a public address,
     * so not per workspace); kept while unpublished.
     */
    handle: text(),
    published: boolean().notNull().default(false),
    publishedAt: timestamp({ withTimezone: true }),
    tagline: text(),
    about: text(),
    location: text(),
    languages: text().array().notNull().default([]),
    website: text(),
    /** `[{ key, enabled }]` in the page's order. */
    blocks: jsonb().$type<{ key: string; enabled: boolean }[]>().notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex().on(t.handle)]
)

export const portfolioServices = pgTable(
  "portfolio_services",
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    title: text().notNull(),
    description: text(),
    /** "From" price in minor units (with `currency`), or none. */
    fromAmount: bigint({ mode: "number" }),
    currency: text(),
    position: integer().notNull().default(0),
    ...timestamps,
  },
  (t) => [index().on(t.workspaceId, t.position)]
)

export const portfolioWork = pgTable(
  "portfolio_work",
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** The project it was made from, if any (only a starting point). */
    projectId: uuid().references(() => projects.id, { onDelete: "set null" }),
    title: text().notNull(),
    summary: text(),
    tags: text().array().notNull().default([]),
    year: integer(),
    /** Shown publicly: set only with the client's OK. */
    clientName: text(),
    position: integer().notNull().default(0),
    ...timestamps,
  },
  (t) => [index().on(t.workspaceId, t.position)]
)

/**
 * Computed daily (and on publish or refresh) from paid invoices, clients
 * and tracked time. Only aggregates: points, stage, badges, stat bands.
 */
export const portfolioSnapshots = pgTable("portfolio_snapshots", {
  workspaceId: uuid()
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  points: integer().notNull(),
  stage: integer().notNull(),
  /**
   * `[{ key, tier, earnedAt }]`, each badge's highest tier, kept once
   * reached. P1 saved `[{ key, earnedAt }]`; normalizeTiers reads both.
   */
  badges: jsonb()
    .$type<{ key: string; tier?: number; earnedAt: string }[]>()
    .notNull()
    .default([]),
  /** "Clients served: Silver at 5 clients" (worked out from exact counts). */
  nextGoal: text(),
  /** `{ clients, hours, onTimeRate, since }` (bands, never money). */
  stats: jsonb()
    .$type<{
      clients: string | null
      hours: string | null
      onTimeRate: number | null
      since: number
    }>()
    .notNull(),
  computedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
})
