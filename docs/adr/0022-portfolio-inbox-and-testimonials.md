# ADR-0022: Public portfolio writes go to an inbox; testimonials need consent and approval

- **Status:** Accepted (2026-12-01; Portfolio P2)
- **Date:** 2026-12-01
- **Deciders:** Billleaf maintainers

## Context

Portfolio P2 lets two kinds of people write into a workspace from outside it:

- **Visitors** of `/p/<handle>` send "Hire me" requests. Anyone on the internet can do this, with no account. Bots will find the form.
- **Clients** write testimonials in the client portal, signed in by emailed link (ADR-0012). These words can end up on a public page with their name.

The app has no captcha. Its throttling is per IP and stored in Redis. Creating a client goes through the plan's client limit (`assertWithinLimit`).

## Decision

**"Hire me" requests land in an inbox** (`portfolio_inquiries`), not in the client list.

- **Becoming a client:** a request only becomes a client when the owner chooses **Make a client**. That needs `portfolio.manage` and `client.create`, and goes through `ClientsService.create`, so the plan limit, the audit entry and the `client.created` webhook apply.
- **Before that:** spam never reaches clients, reports or the plan limit.

**The public form is protected without a captcha:**

1. **A hidden honeypot field (`website`).** People never fill it; a filled one is dropped.
2. **A signed, timed token.** It comes from `GET /v1/public/portfolio/:handle/hire-token`: an HMAC over the handle and the time it was issued, keyed with `BETTER_AUTH_SECRET`. A submission counts only if the token is at least 3 seconds and at most 2 hours old.
3. **Per-IP throttling:** 3 requests an hour on `POST …/hire`.
4. **A daily cap:** 20 requests per workspace in 24 hours.

**Silent drops:** a dropped request gets the same `202` as a kept one, so bots learn nothing. The page always says "Message sent".

**Notices:**

- **To the owners:** an email to the business email (or the owners), with **reply-to** set to the sender, and a push (`portfolio.inquiry`).
- **To the sender:** nothing. An email to an address typed into a public form would let anyone use Billleaf to flood a third party's inbox.

**Testimonials need the client's consent and the owner's approval.**

- **Who can write:** only a portal client with at least one invoice paid in full. They tick a consent box; the time, email, IP and user agent are recorded and never shown.
- **One per client:** the client can edit it while it's pending. Once the owner approves or hides it, it's locked. The client can withdraw a pending one, or ask for an approved one to be removed (`removal_requested`, which takes it off the page at once).
- **What the page shows:** only `approved` testimonials, with the author's name and role. It never shows the client record, invoice, email or IP.
- **Plans:** the testimonials block is a showcase block (Pro and Team). Free workspaces collect and approve testimonials, but don't show them.
- **Points:** approved testimonials count toward the leaf (15 points each) and the "Kind words" badge (ADR-0021).

## Consequences

- A determined bot that waits 3 seconds and rotates IPs can still fill the inbox, up to 20 a day per workspace. That is the accepted worst case: it's visible, can be archived, and harms no other data.
- **Upgrade path:** if spam gets past these checks, add Cloudflare Turnstile to the same endpoint. The token step is where its widget would go.
- Owners must act on requests (convert or archive). The settings tab shows a count of waiting testimonials and new requests.
- Testimonial records keep consent evidence while they exist. Deleting one deletes the evidence too.

## Alternatives considered

- **Create a lead client directly** (the P2 proposal): it puts spam in the client list, and the plan limit fails or blocks real clients.
- **A captcha now:** it needs a third-party account and keys, and adds friction for real visitors. It's kept as the next step.
- **Testimonials without a portal session** (a public link): no proof the writer is the client. The portal session ties the words to a real, paying client.
