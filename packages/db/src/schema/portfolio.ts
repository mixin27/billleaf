import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  primaryKey,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

import { id, timestamps } from "./_shared.js"
import { organization } from "./auth.js"
import { clients } from "./clients.js"
import { invoices } from "./invoices.js"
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
    /** The "Hire me" button and form. */
    hireEnabled: boolean().notNull().default(true),
    hireIntro: text(),
    /** For the opt-in ranking (ADR-0024): design, development, … */
    category: text(),
    /** Opted in to the ranking. */
    ranked: boolean().notNull().default(false),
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
  /** Points earned this calendar year (UTC), for the recap and ranking. */
  yearPoints: integer().notNull().default(0),
  /** "Top 10%" in the category this year, or null (ADR-0024). */
  rankBand: text(),
  rankYear: integer(),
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

/**
 * What clients say, written in the client portal after an invoice is paid
 * (ADR-0022). One per client; shown on the public page only once the owner
 * approves it, and only with the client's consent (recorded here).
 */
export const portfolioTestimonials = pgTable(
  "portfolio_testimonials",
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    clientId: uuid()
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    /** The paid invoice the client wrote it from, if any. */
    invoiceId: uuid().references(() => invoices.id, { onDelete: "set null" }),
    body: text().notNull(),
    authorName: text().notNull(),
    authorRole: text(),
    /** pending, approved, hidden or removal_requested. */
    status: text().notNull().default("pending"),
    consentAt: timestamp({ withTimezone: true }).notNull(),
    /** Who agreed, for the record (never shown). */
    consentEmail: text(),
    ipAddress: text(),
    userAgent: text(),
    approvedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex().on(t.workspaceId, t.clientId),
    index().on(t.workspaceId, t.status),
  ]
)

/**
 * "Hire me" requests from the public page (ADR-0022): kept here until the
 * owner turns one into a client or archives it, so spam never reaches the
 * client list or its plan limit.
 */
export const portfolioInquiries = pgTable(
  "portfolio_inquiries",
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text().notNull(),
    email: text().notNull(),
    company: text(),
    message: text().notNull(),
    /** small, medium, large, ongoing or unsure. */
    budget: text(),
    /** new, converted or archived. */
    status: text().notNull().default("new"),
    /** The client it became. */
    clientId: uuid().references(() => clients.id, { onDelete: "set null" }),
    ipAddress: text(),
    userAgent: text(),
    ...timestamps,
  },
  (t) => [index().on(t.workspaceId, t.status, t.createdAt)]
)

/**
 * Page analytics (ADR-0023): counts per day, nothing about who. Unique
 * visitors are told apart by a salted hash kept in Redis for that day only.
 */
export const portfolioPageStats = pgTable(
  "portfolio_page_stats",
  {
    workspaceId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    day: date({ mode: "string" }).notNull(),
    views: integer().notNull().default(0),
    visitors: integer().notNull().default(0),
    hireOpens: integer().notNull().default(0),
    hireRequests: integer().notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.day] })]
)

/**
 * The yearly recap per workspace (Portfolio P3): computed daily in season
 * (December and January), read by the public page, the share image and
 * the 1 January email. Bands and tiers only.
 */
export const portfolioYearRecaps = pgTable(
  "portfolio_year_recaps",
  {
    workspaceId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    year: integer().notNull(),
    startLevel: integer().notNull(),
    endLevel: integer().notNull(),
    /** `[{ key, tier }]` reached during the year. */
    tiers: jsonb().$type<{ key: string; tier: number }[]>().notNull(),
    clientsBand: text(),
    hoursBand: text(),
    rankBand: text(),
    category: text(),
    computedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** When the 1 January email went out (sent once). */
    emailedAt: timestamp({ withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.year] })]
)
