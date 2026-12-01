# ADR-0024: The portfolio ranking is opt-in, per category, and shown only as a top band

- **Status:** Accepted (2026-12-01; Portfolio P3)
- **Date:** 2026-12-01
- **Deciders:** Billleaf maintainers

## Context

The portfolio proposal ended with an opt-in "top X% in your category this year" badge. A ranking is motivating and good for sharing, but it compares businesses with each other. Done carelessly, it would:

- tell people where someone stands at the bottom;
- reveal a small field's exact order;
- let points leak through, and with them a rough idea of income (ADR-0021).

## Decision

**It's opt-in, within a category.**

- The owner picks what they do (Design, Development, Writing and content, Marketing, Photo and video, Consulting, Other) and ticks **Join the ranking**. Both are off by default. Joining needs a category, and leaving takes effect at once.
- Members of a category are its published, opted-in pages with points this calendar year.

**It's computed daily, as bands only.**

- After the snapshots, the worker runs `PortfolioRepository.rankAll(year)` in one transaction:
  - it clears every band;
  - for each category with at least **20** members (`RANK_MIN_MEMBERS`), it orders members by this year's points (`year_points`, ADR-0023) with `rank()`;
  - it stores a band from `position / members`: **Top 1%, 5%, 10% or 25%** (`RANK_BANDS`);
  - it copies the band to that year's recap.
- **What's never shown or kept:**
  - nothing below the top 25%;
  - no positions, ever, and no points;
  - no ranking at all for categories under 20 members.

**Showing it.**

- The leaf carries `rank: { band, category, year }` only when the page is opted in, the band is for the current year, and there is a band.
- The page shows a chip next to the level ("Top 10% in Design · 2026"), and the recap shows the band for its year.

## Consequences

- People see a reason to grow, and the top quarter of each field gets something to share. No one is told they rank low.
- **Fields under 20 members show nothing.** This limit protects small fields, where a band would almost identify a business. It's easy to change (one constant) if Billleaf grows.
- **Point games:** points come only from things that happened (paid invoices, tracked time, approved testimonials). Gaming the ranking means faking invoices and payments, which is costly and visible to the owner's own books.
- **Early in the year:** in January, everyone's year points start near zero. The ranking is noisy until points build up. The recap still shows the previous year's band.
- **Ties:** `rank()` gives tied pages the same position, which favours them slightly near a band edge. This is acceptable.

## Alternatives considered

- **Percentiles shown exactly** ("Top 37%"): this reveals more, and exposes the lower half.
- **All-time points instead of this year's:** these always favour older workspaces, so newcomers could never place. A yearly ranking also matches the recap.
- **Ranking everyone by default:** a comparison people didn't ask for. Opt-in keeps it a choice.
- **A public leaderboard:** this reveals the order and identities of a field. Bands on each page give the same encouragement without that.
