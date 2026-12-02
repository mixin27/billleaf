# ADR-0025: The timer syncs live over Server-Sent Events, with a silent push for phones in the background

- **Status:** Accepted (2026-12-02)
- **Date:** 2026-12-02
- **Deciders:** Billleaf maintainers

## Context

A timer started on the web didn't appear on the phone until the app was opened or refreshed, and the web only caught a phone's change when the tab regained focus. People expect Clockify-like sync: start on one device, see it running everywhere at once, including the phone's running-timer notification or Live Activity.

Constraints:

- **Small changes.** A timer changes a few times a day per person, and only that person needs to hear about it.
- **No polling.** Polling every few seconds from every tab and phone would cost more than all other traffic together.
- **The API may run on several instances** behind Traefik (DNS-only, no Cloudflare buffering), sharing Valkey.
- **Phones in the background can't hold a connection open.**

## Decision

**A per-user event stream over Server-Sent Events.**

- **`GET /v1/realtime/stream`** (signed-in sessions only, not API keys) sends `text/event-stream`. Each message is a `RealtimeEvent` (`packages/contracts/src/realtime`) carrying the **new state**: `{ type: "timer", workspaceId, running }`. Clients write it straight into their cache (`setQueryData`) instead of fetching again, and refresh lists that include it in the background.
- **Heartbeat and reconnect:** a `: ping` comment every 25 s keeps proxies from closing a quiet stream, and `retry: 5000` sets the reconnect delay. After a reconnect, clients fetch the timer once in case they missed something.
- **Fan-out through Valkey pub/sub:** `RealtimeService.publish(userId, event)` publishes on `rt:u:<userId>`. Each API instance keeps **one subscriber connection** for all its streams, a map of user to open streams, and subscribes to a user's channel only while that user has a stream open there.
- **Limits:**
  - at most **10 streams per user per instance** (`429 too_many_streams`);
  - streams end when the app shuts down, so deploys don't hang.
- **Publishing:** the time service publishes after anything that changes a member's running timer: start (and continue, favourites), edit, stop, deleting the running entry, and an offline-queued change once it reaches the server. Only that member's user hears it.

**Phones: a stream while open, a silent push while not.**

- **In front,** the app holds the same stream (`expo/fetch` streaming) and closes it when it goes to the background.
- **In the background,** each change also queues a **data-only push** (`timer.changed`, with `runningId`) to the member's other phones:
  - it carries no alert or sound (iOS `content-available`, an Android data message);
  - it's sent through the existing push queue as a `silent` job;
  - the phone that made the change sends its own token in `x-push-token` and is skipped.
- **On the phone,** an `expo-task-manager` task (`billleaf.timer-push`) handles the push without opening the app:
  - a stop (`runningId: null`) removes the running-timer notification or Live Activity at once;
  - a start or change fetches the timer and shows or updates it.
- Silent pushes aren't user-facing, so they have no notification setting. Without notification permission they simply don't arrive, and the phone catches up when it's next opened.

**Web fallback.** If the stream stays down for 60 s, the web's running-timer query polls every 60 s until it's back.

## Consequences

- **Fast and cheap:** a change shows on the web and an open phone in about a second, with no polling while the stream is up. The traffic is one idle connection per tab or open app, plus a few bytes per change.
- **Scales across instances:** any instance can publish and any can deliver, and Valkey pub/sub needs no new infrastructure.
- **Best effort:** pub/sub messages to an instance that's briefly disconnected are lost. Reconnect-then-fetch covers this, and the API stays the source of truth.
- **New phone builds needed:**
  - Android picks up `expo-task-manager` on the next build;
  - iOS also needs the `remote-notification` background mode (`enableBackgroundRemoteNotifications`), so TestFlight build 4 must include it.
- **iOS limits background pushes,** so Live Activity updates from a silent push can be delayed by the system. The app corrects itself on open.
- **Extensible:** other live updates (payments arriving, a quote accepted) can use the same stream later by adding event types.

## Alternatives considered

- **Polling:** simple, but every tab and phone asking every few seconds costs far more than the changes, and still lags.
- **WebSockets:** two-way, which we don't need. They also need an upgrade path through Fastify and Traefik and a reconnect protocol of our own; SSE reconnects natively in browsers.
- **A hosted realtime service (Pusher, Ably):** another vendor and secret for one small feature, and harder to self-host (ADR-0007).
- **Push only, no stream:** pushes are throttled, need notification permission, and can arrive seconds late. That's fine as a background fallback, not as the main path.
