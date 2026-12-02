# ADR-0026: Clients see time through capability links and an opt-in portal tab

- **Status:** Accepted (2026-12-02)
- **Date:** 2026-12-02
- **Deciders:** Billleaf maintainers

## Context

Freelancers bill by the hour and clients want to see the hours behind an invoice. Clockify's "shared reports" are a link to a live report that the client opens without an account. Billleaf already has a client portal with email sign-in (ADR-0012), but that only shows documents. A report open to someone outside the workspace has to:

- show only the right client's time;
- never show costs, profit, invoices or other clients;
- hide amounts and who did the work unless the freelancer chooses to show them;
- be easy to turn off.

## Decision

**Shared links (`time_shares`).**

- **Filters:** a link names its client (optional), projects (optional), billable-only, and a period:
  - **relative** (this or last week, this or last month), so one link stays current;
  - or **fixed dates**, at most a year.
- **Visibility switches:** `showAmounts` and `showMembers`, both off by default.
- **The token:**
  - 32 random bytes (base64url), unique, in the URL `WEB_URL/share/time/<token>`;
  - **kept retrievable** (not hashed), like Clockify, so the link can be copied again from Settings. It's a read-only capability to one report, not a sign-in. Revoking ends it at once, and `expiresAt` is optional.
- **Public reads:** `GET /v1/public/time-shares/:token` (and `/csv`) are anonymous and rate-limited, and are marked `no-store` and `noindex`.
- **How a report is built:** the API sets the request context to the share's workspace with only `time.read`, then reuses the Time reports (summary by project, detailed entries, and the CSV with member, amount and invoice columns removed as configured).
  - No `rate.read` means costs and profit can't be computed.
  - Invoice numbers are never included.
  - Unknown, revoked and expired tokens all return the same 404.
- **Housekeeping:**
  - creating and revoking are audited;
  - `lastViewedAt` updates at most hourly, so the freelancer can see whether the client looked;
  - managing links needs the new **`time.share`** permission (owners, and Admin through the 0043 data migration).

**Portal tab.** A workspace setting `portalTime` (`off`, `hours` or `amounts`; off by default) adds a **Time** tab to the client portal. It shows the signed-in client's projects, month by month, through the same report builder, never with member names.

**Phone.** "Share time report" on a client's screen creates a this-month link and opens the share sheet. Links are managed on the web.

## Consequences

- **Easy for clients:** they get a live report without an account, and the freelancer controls exactly what's visible.
- **The URL is the secret:** anyone holding it can read the report. Mitigations:
  - long random tokens;
  - an off switch and optional expiry;
  - `noindex` and `no-referrer`;
  - rate limits;
  - no money shown unless asked.
- **Storing tokens:** keeping the token in plain text trades a little at-rest protection for usability. A database leak would expose report links, which the reports themselves (time entries) don't make much worse.
- **Range:** reports cover at most a year (the Time reports limit), and entries are paged 100 at a time.

## Alternatives considered

- **Portal only:** clients would need an email sign-in for every look, and people who aren't contacts couldn't be sent a report.
- **Hashed tokens, shown once:** safer at rest, but "copy the link again" is what people expect from shared reports.
- **Static PDF exports:** these go stale at once. A live link matches the Clockify workflow the request asked for.
