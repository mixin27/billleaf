# Future plan

Work we've agreed to do later, with enough detail to pick up without re-research. The [roadmap](roadmap.md) lists phases; this page holds the next concrete items and their order.

## Done so far

- **Core loop:** clients, quotes, contracts, projects and tasks, time tracking, invoices, payments and receipts, recurring invoices, dashboard.
- **Time tracking (Clockify-style):** tracker with tags, weekly timesheet grid, reports with CSV export, Clockify CSV import.
- **Client portal:** magic-link sign-in; quotes accepted or declined online; contracts e-signed with a signature certificate; invoices and receipts; payment proofs ([ADR-0012](../adr/0012-client-portal-magic-links.md)).
- **Getting paid without card gateways:** payment instructions (bank, wallet, QR) on invoices, emails and the portal; clients upload proof and the freelancer confirms it.
- **SaaS billing:** plans and limits; manual subscription payments approved by platform admins, with reminders and a 7-day grace period ([ADR-0013](../adr/0013-manual-payments-for-subscriptions.md)).
- **Platform admin portal:** workspaces, users (ban, impersonate), jobs, audit log, approvals, pricing. Two-factor authentication for everyone, required for admins.
- **Launch readiness:** public home and pricing pages, Terms and Privacy pages, data export (ZIP of CSVs) and workspace deletion.
- **Payment reminders:** clients are emailed about unpaid invoices on the days the workspace picks (before, on and after the due date), each once; paused per invoice.
- **Account deletion:** users delete their own login once they aren't the only owner of a workspace.
- **Credit notes:** corrections and partial refunds for issued invoices (full or partial, numbered CN-0001), lowering the balance first and showing any refund due; PDF, email, void, a list page, and credits in the portal, dashboard and tax summary.
- **Expenses:** spending with receipts (photo or PDF) and categories; billable expenses onto a client's draft invoice (released if the draft is deleted or the invoice voided); Reports → profit & loss per month, expenses by category, and a tax summary.
- **Import history with undo:** Time → Import lists past imports (app, file, who, counts); Undo deletes an import's entries except invoiced or locked ones, and can be run again once they're freed.
- **CJK PDF fonts:** Chinese (Simplified/Traditional), Japanese and Korean on every PDF; fonts fetched on first use (pinned, checksummed, cached in a volume) so the image stays small.
- **Toggl Track and Harvest imports:** next to Clockify in Time → Import (one `import/{source}` endpoint); Harvest rows come in as duration-only entries; people matched by email or unique name.
- **Time rules:** per-entry rounding (up / nearest / down to 1–60 min) on invoices, project amounts and reports (with an exact-time toggle), and a lock date before which time can't change.
- **Faster time entry:** favourites (pinned entries started in one click or with keys 1–9) and keyboard shortcuts (S timer, N log time, arrows/T/W on the calendar and timesheet, ? for the list).
- **Timesheet approvals (Team):** members submit weeks; approvers approve or send back with a note (emails and webhooks both ways); submitted/approved weeks lock; only approved time is invoiced.
- **Time calendar:** a week/day calendar of your own time (workspace time zone) where you drag to log, move and resize entries; duration-only entries wait in a "No set time" row until placed.
- **Rates and budgets:** billable rates per task, project, member and workspace default (the most specific wins; invoiced time keeps its rate), member cost rates with cost and profit on projects and reports, time and money estimates with progress bars, a dashboard card, and owner alerts at 80% / 100%.
- **Developer API:** workspace API keys (Settings → API keys) that act as their creator with chosen permissions, a public API reference at `/docs/api`, per-key rate limits and audit; Pro and Team ([ADR-0015](../adr/0015-workspace-api-keys.md)).
- **Outgoing webhooks:** signed event deliveries to other apps (clients, quotes, contracts, invoices, payments, proofs) with retries, a delivery log with resend, test events, secret rotation, and auto-off after repeated failures; Pro and Team ([ADR-0014](../adr/0014-outgoing-webhooks.md)).
- **Export with PDFs:** owners get a ZIP of every record plus all document PDFs by email; admins see each workspace's plan payments.
- **Docs site and brand:** a public help center and developer docs (Fumadocs, static, with search and a generated API reference) linked from the app; the unfurling-leaf logo with icons for web, email and mobile ([ADR-0016](../adr/0016-docs-site.md), [brand](brand.md)).
- **Deploy readiness:** production compose stack, pinned images, approval gate, smoke test, [Dokploy runbook](../infrastructure/dokploy-runbook.md).
- **Quotes know their project:** an accepted quote links to the project started from it (one per quote), on the web and the phone.
- **Rich contract editor:** contracts and templates are written in a WYSIWYG editor (headings, lists, bold, italic, links, rules, merge-field chips, paste from Word or Google Docs, a Source tab). It still saves the same Markdown, so PDFs, the portal and signature evidence are unchanged.
- **Mobile app** ([ADR-0017](../adr/0017-mobile-app-expo-native-auth.md)): sign in, workspaces, Home, the timer and time entries, invoices and payments, quotes, contracts, clients and projects, expenses with receipt photos, and timesheet approvals in both directions.
- **Push notifications** ([ADR-0018](../adr/0018-push-notifications-expo.md)): through Expo's push service, behind a provider interface. Quotes answered, contracts signed, payments and proofs, timesheets submitted, and your own week reviewed; each type can be turned off per person.
- **Production deploy:** live on Dokploy ([runbook](../infrastructure/dokploy-runbook.md)). Releases are `v*` tags; v0.1.16 is the latest.
- **Android pass:** the mobile app was checked screen by screen on Android. Tablet layouts followed: the tab header lines up with the content column, and Time splits into a week picker and entries on wide tablets.
- **Offline cashbook and time on mobile:** entries, the timer and logged time work without a connection, queue on the phone, and sync in order; cloud icons per row, an offline strip, and an Offline changes screen for anything refused ([ADR-0020](../adr/0020-offline-writes-mutation-outbox.md), [proposal](offline-first.md)).
- **Portfolio P2:** tiered badges, 15 leaf levels, a redesigned page and collector share card, testimonials through the client portal, and a "Hire me" inbox ([ADR-0022](../adr/0022-portfolio-inbox-and-testimonials.md)).
- **Public portfolio (P1):** a public page per business at `/p/<handle>`, with profile, services, selected work and stat bands (Pro), and a leaf that grows from seed to tree with badges. It is built from a daily snapshot, never live business data. It has a share card, and Share and Open on the phone's Account screen ([ADR-0021](../adr/0021-public-portfolio-from-daily-snapshots.md), [proposal](portfolio.md)).

- **Writing on mobile:** invoices and quotes (a shared editor with line sheets, live totals and decimal-comma prices; issue or mark sent, duplicate, delete) and contracts (start from a template, plain text with merge-field chips and a preview). Online only (ADR-0020). The line-form helpers moved to `packages/contracts`, shared with the web.
- **Live timer sync** ([ADR-0025](../adr/0025-live-timer-sync-sse.md)): a timer started or stopped on the web or a phone shows everywhere within a second (Server-Sent Events over Valkey pub/sub), and a silent push keeps the phone's running-timer notification in step while the app is closed.
- **Time shared with clients** ([ADR-0026](../adr/0026-time-share-links.md)): Clockify-style report links (relative or fixed dates, amounts and names optional, revocable, CSV) and an opt-in Time tab in the client portal.
- **Crypto wallets** ([ADR-0027](../adr/0027-crypto-payments-manual.md)): a payment method for invoices and Billleaf plans (coin, network, address), paid by proof with a required transaction hash and a block-explorer link; recorded as Crypto. No custody or on-chain checks.
- **Google Safe Browsing:** the review of billleaf.com passed (2026-12-01); Chrome no longer warns about the site.
- **Portfolio P3:** page analytics and Turnstile on Hire me ([ADR-0023](../adr/0023-portfolio-analytics-and-turnstile.md)), the yearly recap (on the page and as a share image every December and January, and emailed on 1 January), and the opt-in ranking shown only as a top band within a category ([ADR-0024](../adr/0024-portfolio-ranking-as-bands.md)). The portfolio proposal is complete.

## Next, in order

1. **Push on iOS:** the APNs key is on EAS and TestFlight builds are signed (see `apps/mobile/README.md`). Still to do: check delivery on a real iPhone. Android delivery works.
   Rebuild for TestFlight (build 4) first, so the iOS app picks up the newer push types, the writing screens and the silent timer push (`expo-task-manager` and the `remote-notification` background mode, ADR-0025).
2. **Mobile follow-ups** below (large text on iOS).
3. **Small follow-ups** (table below), when someone needs them.

### Parked mobile items

Written down so they can be picked up later without re-research.

- **Large text on iOS.** Android was checked at the largest font size (2×) and fixed (2026-11-30). Still to do: 2× text size on the **iPhone** simulator (avoid the iPad simulator: it pushes the Mac's load to ~400) for Home, Time, Money, More, Account, the timer and the forms.
- **iOS Live Activity setup (the user's job).** The timer Live Activity target lives in `apps/mobile/targets/timer-activity`, built by `@bacons/apple-targets`. Before it can run:
  1. ~~register the widget bundle id `com.billleaf.app.timeractivity`~~ done 2026-12-01 (no App Group needed), with App Store profiles for both targets (see the iOS signing section of `apps/mobile/README.md`);
  2. ~~set `ios.appleTeamId` in `apps/mobile/app.json`~~ done;
  3. run a signed build and check the Live Activity on a real iPhone (start, tick, stop from the app and from the activity).

## On hold

- **App store release.** EAS builds, store listings and screenshots. The Apple and Google Play developer accounts exist; this waits until the Apple account can be used on a device (signed builds, push on iOS, the Live Activity).

## Later

### Online payments

When a provider serves the operating country (a Merchant of Record for subscriptions, or a local gateway such as KBZPay merchant APIs). As of 2026-12-01, 2C2P doesn't support Myanmar, so this stays parked until a provider does:

- **Subscriptions:** another `BillingProvider` adapter next to `manual`. Both can coexist, since each subscription records its provider.
- **Invoices:** payment links on invoices and in the portal. Webhooks record payments and issue receipts automatically.

### Product

- **Portfolio P3:** the yearly recap card and the opt-in ranking; page analytics (views, Hire me requests); Turnstile on the Hire me form if spam gets through. See the [proposal](portfolio.md).
- **Integrations:** Zapier/Make templates built on the webhooks and API keys.
- **OAuth applications:** third-party apps that other workspaces connect with a consent screen (client ID/secret, redirect URLs, per-app revocation), reusing API-key scopes.
- **Teams/agencies:** per-seat pricing.
- **i18n:** translated UI, emails and PDFs, if a market needs it.

### Time tracking, later tier

- **Reminders:** idle detection and reminders (needs a browser extension or desktop app).

## Small follow-ups

| Item                    | Notes                                                                                                                      | Size |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---- |
| Past-due banner (other) | Waits for an online payment provider: for its `past_due` status (manual plans have theirs). 2C2P doesn't serve Myanmar yet | S    |
