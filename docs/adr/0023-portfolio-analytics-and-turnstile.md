# ADR-0023: Cookie-free portfolio analytics, and Turnstile that fails open

- **Status:** Accepted (2026-12-01; Portfolio P3)
- **Date:** 2026-12-01
- **Deciders:** Billleaf maintainers

## Context

Owners want to know whether their public page (`/p/<handle>`) is seen and whether Hire me brings requests. The page is server-rendered and cached for 60 seconds (ADR-0021), so the server can't count visits. Its visitors aren't Billleaf users: we have no consent to track them and don't want to.

Hire me is protected by a honeypot, a signed timed token, throttling and a daily cap (ADR-0022). That ADR named Cloudflare Turnstile as the next step if spam got through. A Turnstile widget now exists for billleaf.com.

## Decision

**Analytics are counts per day, and nothing else.**

- **The beacon:** the public page sends `POST /v1/public/portfolio/:handle/event` with `{ kind: "view" | "hire_open" }` after it loads, and again when the Hire me dialog opens.
  - It uses `fetch` with `keepalive` and no credentials.
  - It sets no cookies and reads no storage.
  - The route is anonymous, throttled to 30 a minute per IP, and always answers 204.
- **Who isn't counted:** requests with no user agent or a bot-like one (crawlers, link unfurlers, scripts), and pages that aren't published.
- **What's stored:** `portfolio_page_stats` holds, per workspace and UTC day, `views`, `visitors`, `hire_opens` and `hire_requests`. A kept Hire me request adds to `hire_requests`. Days older than 400 are pruned by the daily job.
- **Telling visitors apart:**
  - A visitor is a SHA-256 hash of the day, IP and user agent, salted with the server secret.
  - It lives in a Redis set for that workspace and day, and expires after two days.
  - It is never written to the database, can't be linked across days, and is only used to decide whether to add one to `visitors`.
- **What the owner sees:** `GET /v1/portfolio/analytics?days=30` (`portfolio.read`) returns every day of the range, with totals. Nothing about individual visitors exists to show.

**Turnstile is on when both keys are set, and fails open.**

- **Configuration:** `TURNSTILE_SITE_KEY` (public) and `TURNSTILE_SECRET_KEY` (secret), on the API and worker. With both set:
  - `hire-token` returns the site key;
  - the dialog loads Cloudflare's script and renders the widget explicitly, with `action: "hire"`, appearing only when it needs interaction;
  - the form sends the widget's token.
- **The check:** the API sends `secret`, `response` and `remoteip` to `siteverify` with a 5-second timeout. It accepts only `success`, `action === "hire"`, and a `hostname` that is the web app's host. `localhost`, `127.0.0.1` and Cloudflare's test host `example.com` are also accepted, but only outside production.
- **Failures:** a missing or failed token is dropped quietly, like the honeypot (still 202).
- **Fails open:** if Cloudflare can't be reached (an error or a non-2xx answer), the request is **kept**. The other checks still apply.
- **Tokens are single use:** the form resets the widget after a send that didn't go through.

## Consequences

- Owners get useful numbers (views, visitors, Hire me opens and requests) with no cookie banner and no personal data stored.
- Counts are approximate, by design:
  - two people behind one IP with the same browser are one visitor;
  - one person on two networks is two;
  - people with JavaScript off aren't counted;
  - views of the share image (fetched and cached by other platforms) can't be counted.
- **Fail-open trade-off:** a Cloudflare outage lets unverified requests through, still limited to 3 an hour per IP and 20 a day per workspace. We prefer that to losing a real client's enquiry. Cloudflare's own guide suggests failing closed; this is a deliberate exception.
- **Who holds the secret:** the Turnstile secret only lives in the deployment environment (Dokploy) and local, git-ignored env files. Rotating it in Cloudflare needs the same change in Dokploy.

## Alternatives considered

- **A third-party analytics script** (Plausible, Google Analytics): another processor seeing every visitor, and a script on every page, for numbers we can count ourselves.
- **Counting server-side in the page render:** wrong behind the 60-second cache, and it would count crawlers.
- **Storing hashed visitors in Postgres:** this works, but keeps a long-lived per-visitor record we don't need. Redis with a two-day expiry is enough to decide "new today".
- **Turnstile failing closed:** safer against spam during an outage, but it silently loses real enquiries, the one thing the form exists for.
