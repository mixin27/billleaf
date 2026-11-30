# ADR-0020: Offline writes on mobile through a persisted mutation outbox with client-generated ids

- **Status:** Accepted (2026-11-30; O1 and O2 done)
- **Date:** 2026-11-30
- **Deciders:** Billleaf maintainers

## Context

The mobile app (ADR-0017) reads offline: TanStack Query's cache is persisted for 7 days (`apps/mobile/src/lib/query-persist.ts`). Writes are not: mutations use `networkMode: "always"` and fail at once offline (`src/lib/query-client.ts`). There is no local database.

The most frequent writes are time entries (including starting and stopping the timer) and cashbook entries. Cashbook apps such as CashBook advertise working offline, most likely through Firestore's offline cache with last-write-wins (inferred; see the [proposal](../product/offline-first.md)).

The API isn't ready for replayed writes:

- ids are UUIDv7 generated on the server, and create DTOs take no client id or idempotency key, so a retried create duplicates;
- the timer takes start and stop times from the server clock (`apps/api/src/modules/time/time.service.ts`);
- `time_entries` is hard-deleted (`cashbook_entries` has `deletedAt`);
- there's no check that an edit is based on the latest version.

## Decision

We will support offline writes for **Time** (timer start/stop, log, edit, delete) and **Cashbook entries** (add, edit, delete in existing books) with a **persisted mutation outbox**, not a sync engine:

1. **Outbox:** TanStack Query paused mutations. Offline-capable mutations use `networkMode: "offlineFirst"`, a `mutationKey` with `setMutationDefaults`, are persisted with the query cache, and resume with `resumePausedMutations()` after restore. They apply optimistic updates to cached lists.
2. **Client-generated ids:** create endpoints accept an optional UUIDv7 `id`. A replay with an existing id returns the existing row (idempotent).
3. **Client time for the timer:** start and stop accept `startedAt` / `endedAt`, rejected if in the future (beyond a small skew) or older than a fixed limit.
4. ~~Soft delete for `time_entries`~~: **dropped in O2 (2026-11-30).** An idempotent `DELETE` (deleting an entry that's already gone returns 204) is enough for the outbox, which refetches after syncing rather than pulling deletes from other devices. Soft delete would have meant a migration and a `deleted_at` filter on every time query (reports, invoicing, approvals, budgets). Revisit if we add pull-based sync.
5. **Optimistic concurrency:** edits and deletes send `expectedUpdatedAt`; a mismatch returns 409 "changed on another device", and the server version wins.
6. Everything else (books, members, roles, settings, issuing documents, reports, PDFs) stays **online-only**.

The sync-status UI (pending count, per-row marker, "Last synced", failed items with Retry/Discard) is part of the feature.

## Consequences

- Offline writes with no new infrastructure or vendor; permissions, tenancy and audit stay in the REST API.
- Client ids and idempotent creates also make normal flaky-network retries safe on web and mobile.
- Conflicts are coarse: the server version wins and the user re-applies their change. Acceptable for single-entry edits; the UI must make it visible.
- The outbox lives in the persisted query cache. It suits hours to days offline with a modest queue, not large offline datasets or on-device search.
- Trusting device clocks for timer times needs bounds and audit; the server still records `createdAt`.
- Follow-up: a migration for `time_entries.deleted_at`, DTO changes (`id`, `expectedUpdatedAt`, timer times), queries and reports filtering deleted rows, and `pnpm gen:api-client`.

## Alternatives considered

- **PowerSync** (self-hosted, FSL, SQLite on device, uploads via our REST API) — the best fit if we outgrow the outbox; too much for two entities now.
- **expo-sqlite with pull-since-cursor endpoints** — full local database; more code than needed today.
- **WatermelonDB** — we'd build its sync protocol on the API.
- **ElectricSQL** — read-path sync only; writes would still need an outbox.
- **Zero** — needs its own sync server and permission layer.
- **Replicache** — browser-only; doesn't fit React Native.
- **Keep failing offline** — simplest, but loses entries in exactly the places these features are used.
