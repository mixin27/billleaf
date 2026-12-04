# Status page, notices and maintenance mode

Three tools, from "something might be wrong" to "we're working on it":

| Tool             | Where                                | When                                              |
| ---------------- | ------------------------------------ | ------------------------------------------------- |
| Status page      | `status.billleaf.com` (Better Stack) | Always. Monitors post outages on their own.       |
| Notices          | Admin › Notices                      | Planned maintenance, incidents, news (banners).   |
| Maintenance mode | Admin › Notices › Maintenance mode   | Work that needs Billleaf offline (big migration). |

## Status page (hosted, outside our servers)

It must keep working when the VPS doesn't, so it lives on Better Stack's
free tier, not on Dokploy.

1. Sign up at betterstack.com (Uptime). Free tier: 10 monitors, 3-minute checks, one status page.
2. **Monitors** (HTTP, expect 200; alert by email and the phone app):
   - `https://billleaf.com/healthz` (web)
   - `https://api.billleaf.com/health` (API readiness: Postgres and Valkey)
   - `https://docs.billleaf.com` (docs)
3. **Status page:** add the three monitors as "Web app", "API" and "Docs".
   Custom domain `status.billleaf.com`.
4. **Cloudflare DNS:** `CNAME status → statuspage.betteruptime.com`,
   **DNS only** (grey cloud), so Better Stack can issue the certificate.
5. Point the apps at it:
   - GitHub repository variable `STATUS_URL=https://status.billleaf.com`
     (web, baked in at build as `NEXT_PUBLIC_STATUS_URL`; redeploy web).
   - `STATUS_URL` in the API's environment (Dokploy). The mobile app reads
     it from `GET /v1/public/status`, so no new app build is needed.
     `EXPO_PUBLIC_STATUS_URL` overrides it in a build if ever needed.

Until `STATUS_URL` is set, the apps hide every "Status" link.

The monitors replace Uptime Kuma in [Observability](observability.md) for
"API or web down".

## Posting an incident

1. Post it on the status page (Better Stack › Status page › Report an incident).
   Update it as you learn more; resolve it when fixed.
2. For anything users will notice for more than a few minutes: **Admin ›
   Notices › New notice**, kind **Incident**, link to the status page.
   Incidents show first and can't be dismissed. **End now** when it's fixed.

## Planned maintenance

1. A few days ahead: **New notice**, kind **Maintenance**, with the start and
   end times and **Show from** set to when people should start seeing it.
2. **Email users** on that notice opens a prefilled announcement (Admin ›
   Emails). Check the audience is **Everyone**, send a test, then schedule it.
3. Schedule the same maintenance on the status page.
4. At the start, if the work needs Billleaf offline: **Turn on maintenance
   mode**, with a message and "Back by". Platform admins keep working
   normally (to check the result); everyone else gets the maintenance screen.
5. When done: **Turn off**. Open apps notice within 30 seconds.

## How maintenance mode works

- Stored in `platform_settings` (key `maintenance`), mirrored in Valkey, and
  cached in each API process for 5 seconds.
- A Fastify `onRequest` hook (`apps/api/src/admin/notices/maintenance-gate.ts`)
  answers `503 {code: "maintenance", detail, until}` with `Retry-After: 60`.
  Exempt: `/health*`, `/v1/public/status`, `/api/auth/*`, `/v1/admin/*`, and
  any request signed in as a platform admin.
- If neither Valkey nor Postgres answers, the gate fails open (off): the
  rest of the API is failing anyway.
- The web app and the mobile app watch for that 503 and show a full-screen
  maintenance page that polls `/v1/public/status`.
- The worker keeps running: queued emails and jobs still go out.
