# Proposal: public portfolio with a growing leaf

- **Status:** P1 built (2026-12-01): see [ADR-0021](../adr/0021-public-portfolio-from-daily-snapshots.md). P2 and P3 are still proposals.
- **Date:** 2026-11-30

## What P3 shipped (2026-12-01)

- **Page analytics:** views, visitors, Hire me opens and requests per day, counted without cookies or personal data ([ADR-0023](../adr/0023-portfolio-analytics-and-turnstile.md)).
- **Turnstile on Hire me:** on when its keys are set. It fails open if Cloudflare can't be reached.
- **Yearly recap:** every December and January, on the page, as a 1080×1350 share image, and in a 1 January email. It covers the leaf's growth, the tiers reached, and the year's bands.
- **Opt-in ranking:** within a category, by this year's points, shown only as Top 1, 5, 10 or 25%, and only for categories with at least 20 members ([ADR-0024](../adr/0024-portfolio-ranking-as-bands.md)).
- **Differences from the proposal:** the ranking is by category bands rather than "top X%" as an exact figure; the recap is built from stored daily figures rather than a separate year-end job.

## What P2 shipped (2026-12-01)

- **The page leads with the leaf:** a medallion with 15 levels (Seed I to Tree III) and a badge shelf right under the hero.
- **Tiered badges:** seven badges with five tiers each, Bronze to Diamond, each tier a different shape. Badges pop in and flip when they reach a new tier. A next goal is shown ([ADR-0021](../adr/0021-public-portfolio-from-daily-snapshots.md) holds the snapshot rules).
- **Share card:** link previews show a collector card whose frame gets rarer with the stage. Settings shows it tilting, with Download.
- **Testimonials:**
  - written by paying clients in the client portal, with recorded consent;
  - shown only once the owner approves them, on Pro and Team;
  - each one counts toward the leaf and the "Kind words" badge.
- **Hire me:** requests land in an inbox in Settings → Portfolio, not in clients. The owner replies by email, makes a client, or archives. The form is protected by a honeypot, a signed timed token, throttling and a daily cap, with no captcha ([ADR-0022](../adr/0022-portfolio-inbox-and-testimonials.md)).
- **Differences from the proposal:**
  - "Hire me" doesn't create a lead client directly;
  - no captcha yet;
  - no page analytics yet.

## What P1 shipped

Decisions made while building it, where they differ from or settle the proposal below:

- **Per workspace.** One page per business, with a handle unique across Billleaf. It starts as the workspace slug when that is free.
- **Blocks:** profile, services, selected work, stats, and the leaf. Testimonials and "Hire me" wait for P2. Selected work has no cover images yet. An unnamed client shows nothing, rather than "a client in <industry>".
- **The leaf** is drawn from the logo in five stages (`packages/brand/src/growing-leaf.tsx`). Points and stages are as proposed, without testimonials: stages start at 0, 50, 200, 600 and 1,500 points. The six badges are first paid invoice, first client, 10 clients, 100 hours, 1,000 hours, and one year.
- **Plans:** on Free the page shows profile, services, the leaf and badges. Pro and Team add selected work, stats and block order (the `portfolioShowcase` feature). Analytics waits for P2.
- **Freshness:** snapshots are daily, on publish, and on Refresh. The web page is cached for 60 seconds, so unpublishing shows within a minute.
- **Where:** Settings → Portfolio on the web. On the phone, Account shows "Share your page" and "Open your page" once it's published, and a link to set it up otherwise. The share card is the page's Open Graph image; there's no separate PNG download yet.
- **Not yet:** a separate "Preview as public" (the published page is the preview), seasonal leaf touches, and a `noindex` mode (an unpublished page is a 404).

A freelancer's work in Billleaf already proves a lot: clients served, invoices paid, hours tracked. This proposal turns that into a **public business page** the owner can share, and a **growing leaf** (the Billleaf mark) that grows as the business does. The page sells the freelancer; the leaf gives them a reason to keep coming back and to share it.

## The public page

Lives at `billleaf.com/p/<handle>`. It's server-rendered by the web app, with an Open Graph image and SEO metadata (title, description, canonical URL; `noindex` until published).

The owner chooses every block, and the order:

| Block              | Contents                                                                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Profile**        | Name, logo, tagline, location, languages                                                                                                    |
| **Services**       | Service name, short description, a "from" price (money in minor units + currency, shown as "from US$300")                                   |
| **Selected work**  | Project title, summary, cover images, tags. The client's name shows only with that client's consent; otherwise "a client in <industry>"     |
| **Testimonials**   | Collected through the client portal after an invoice is paid; shown only after the owner approves each one                                  |
| **Stats** (opt-in) | Bands and badges only (see below)                                                                                                           |
| **The leaf**       | The current growth stage and earned badges                                                                                                  |
| **"Hire me" form** | Name, email, a message, optional budget band. Creates a **lead** client in the workspace and emails the owner. Rate-limited, with a captcha |

### Stats are bands, never raw money

Nothing on the page reveals revenue or exact counts. Stats are rounded down into bands or shown as badges:

- "50+ clients served"
- "1,000+ hours tracked"
- "On-time payment rate 95%" (share of invoices paid by their due date, rounded down to 5%)
- "Working with Billleaf since 2026"

Money totals are never shown, not even as bands.

## The growing leaf

The brand mark grows through five stages:

**seed → sprout → leaf → branch → tree**

Growth comes from **points**, computed from activity:

| Source                | Points (starting values, to tune)  |
| --------------------- | ---------------------------------- |
| Distinct clients paid | 20 each                            |
| Invoices paid         | 5 each                             |
| Hours tracked         | 1 per 10 hours                     |
| Months active         | 10 per month with any paid invoice |
| Approved testimonials | 15 each                            |

Points only grow from things that happened (paid, tracked, approved), so voiding a draft or deleting a client can't be gamed. A voided invoice's points are removed at the next snapshot.

**Milestone badges** are earned once and kept: "First paid invoice", "First client", "100 hours", "1,000 hours", "10 clients", "First testimonial", "One year on Billleaf".

**Seasonal touches:** the leaf picks up seasonal colour or details (autumn tint, winter frost, new-year sparkle) by date. Purely cosmetic, no points.

**Rendering:**

- SVG on the page, built from the brand assets in `packages/brand`, so it stays sharp and themeable;
- a shareable **PNG card** (leaf, stage, badges, handle) for social posts, generated with the OG image pipeline;
- a yearly **"Wrapped"-style recap card** in December/January: stage reached, badges earned this year, hours band, clients band.

## Competition (later)

An opt-in "**top X% in your category this year**" badge. Computed only from bands and points across opted-in workspaces, never from money. It ships only once there are enough opted-in workspaces per category for the percentile to mean anything and not identify anyone.

## Privacy

- **Off by default.** Nothing is public until the owner publishes.
- Each block is toggled on its own.
- **Preview as public** shows exactly what a visitor sees.
- **One-click unpublish** takes the page down at once (the handle stays reserved).
- Only aggregates are ever exposed: no invoice, amount, client or time entry is readable through the public endpoint.
- Client names and testimonials need the client's consent, recorded with the testimonial.

## Building it

- **API:** a `portfolio` module in `apps/api/src/modules/portfolio` (skill: `new-api-module`):
  - workspace routes for settings, blocks, handle (unique, reserved words blocked) and publish state;
  - a **public read endpoint** (`GET /public/portfolio/:handle`), unauthenticated, cached, returning only the published blocks and the latest snapshot;
  - the "Hire me" endpoint, rate-limited, creating a lead client and queuing the email.
- **Worker:** a **daily points-snapshot job** (BullMQ) that computes each published workspace's points, stage, badges and stat bands into a snapshot table. The public page reads only the snapshot, never live business tables.
- **Testimonials:** a request appears in the client portal after an invoice is paid; the owner approves or hides each one.
- **Web:** a settings page (`apps/web/features/portfolio`, skill: `new-web-feature`) with block toggles, ordering and preview; the public route `/p/[handle]` with OG image generation.
- **Mobile:** "Share my portfolio" on Account (or More): the link and the PNG card through the share sheet.
- **Permissions** (skill: `add-permission`, catalog in `packages/contracts/src/iam/permissions.ts`): `portfolio.read` and `portfolio.manage`.
- **Docs:** a help page in `apps/docs/content/docs`.

## Plan gating

| Free                                            | Pro (and Team)                                                                          |
| ----------------------------------------------- | --------------------------------------------------------------------------------------- |
| Basic page: profile, services, the leaf, badges | Custom blocks and ordering, testimonials, page analytics (views, "Hire me" submissions) |

Gated through entitlements (e.g. `portfolio.testimonials`, `portfolio.analytics`), never plan names.

## Phases

1. **P1:** the page (profile, services, selected work, stats), the leaf and badges, the snapshot job, publish/unpublish, the share card.
2. **P2:** testimonials through the portal, the "Hire me" form and lead clients.
3. **P3:** the yearly recap card and the opt-in ranking.

## Open questions

- **Handle per workspace or per user?** Per workspace matches tenancy and a business page; per user fits a freelancer who runs several workspaces. Leaning per workspace.
- **Custom domain?** (`portfolio.example.com` pointing at Billleaf.) Useful for Pro, but needs TLS issuance per domain on the server. Probably after P3.
