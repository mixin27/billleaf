# ADR-0021: Public portfolio pages are served from a daily snapshot, never live business data

- **Status:** Accepted (2026-12-01; phase 1 done)
- **Date:** 2026-12-01
- **Deciders:** Billleaf maintainers

## Context

A workspace can publish a public page at `billleaf.com/p/<handle>` ([proposal](../product/portfolio.md)): profile, services, selected work, stats, and a leaf that grows with real activity. This is the first page in Billleaf that anyone on the internet can read without a session, and it is built from the most sensitive data the product holds: paid invoices, clients and tracked time.

The risks:

- **Leaking business data.** A query, join or serializer mistake on a public route could expose amounts, client names or invoice ids.
- **Inferring it.** Exact counts that change live ("37 clients", "1,214 hours") let a competitor or client watch a business week by week.
- **Load.** An unauthenticated page can be hit by crawlers and link unfurlers. Aggregating invoices and time on every view would put that load on the business tables.

## Decision

We will serve the public page only from a per-workspace **snapshot** of aggregates and the owner's own page content. The public path never queries the business tables.

- **Snapshot:** `portfolio_snapshots` holds points, stage (1–5), earned badges (kept once earned), and stat **bands** (clients 1+/5+/10+/25+/50+/100+; hours 10+ to 5,000+; on-time rate rounded down to 5%, only with 5 or more paid invoices; the year joined). It has no money and no ids. Points are kept for the owner only and never leave the workspace routes.
- **When it's computed:** by the worker's daily `portfolio` job (`20 3 * * *`, fanning out over published pages), on publish, and on the owner's Refresh (throttled). Only SQL aggregates are read (`PortfolioRepository.activity()`).
- **Public endpoint:** `GET /v1/public/portfolio/:handle` (`@AllowAnonymous`, 60 requests a minute, `cache-control: public, max-age=300`, excluded from the API reference) returns only published, enabled, plan-allowed blocks: the page fields the owner typed, their services and work, the bands and the leaf. Client names appear only on work items where the owner entered them. The logo is streamed through `/:handle/logo` (one-day cache) because presigned URLs expire.
- **Web:** `/p/[handle]` is a server component that fetches that endpoint, revalidated every 60 seconds, with metadata and an Open Graph image built from the same response. It is in the proxy's public paths as `/p/`.
- **Handles** are unique across Billleaf, 3–30 characters of `a-z0-9-`, with reserved words blocked. An unpublished page answers 404, and its handle stays reserved.
- **Plans:** profile, services and the leaf are on every plan. Selected work, stats and block order need the `portfolioShowcase` feature (Pro, Team). Data is kept when a plan drops, and comes back on upgrade.

## Consequences

- A bug in the public route can only expose what is already meant to be public; the snapshot holds nothing else.
- Public traffic costs one primary-key read per page, plus the web's 60-second cache in front of it.
- Stats lag real activity by up to a day (or until Refresh). We accept this: bands change rarely, and the lag also blurs exact timing.
- Unpublishing reaches visitors within a minute, not instantly, because of the web cache. The help page says so.
- Points and band thresholds are constants in `packages/contracts/src/portfolio/portfolio.ts`. Changing them changes every page at the next snapshot. Badges already earned are kept.
- Follow-ups (P2, P3): testimonials and a "Hire me" form will need their own public write routes with rate limits and a captcha, and they are out of scope here. The yearly recap and ranking would read snapshots too.

## Alternatives considered

- **Compute on each view, with a cache.** Simpler, with no job. But every cache miss runs aggregates over business tables on an unauthenticated route, and the code path that builds the public page would have access to invoice data.
- **A static page published to object storage.** It has no server load and survives an API outage, but it needs a rebuild on every edit and plan change, and it gives up per-request 404 on unpublish.
- **Exact numbers.** They are more impressive on day one, but they reveal a business's trajectory to anyone watching. Bands and badges carry the same signal without that.
