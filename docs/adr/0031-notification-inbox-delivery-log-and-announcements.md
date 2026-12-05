# ADR-0031: Notification inbox, delivery log and push announcements

- **Status:** Accepted
- **Date:** 2026-12-05
- **Deciders:** Founder / lead engineer

## Context

Push notifications (ADR-0018) go out through Expo: a send returns a
ticket per device, and about 15 minutes later Expo's receipts say whether
Apple or Google took the push. When pushes stopped reaching phones after
the first store release, nothing showed which devices a user had or what
happened to each push. Only log lines did, and finding the cause took a
day.

Products with mature notification handling (OneSignal, Firebase Cloud
Messaging, Braze, Linear, Slack) offer four things:

1. **Devices and a test push:** see a user's phones, send one a test push,
   remove a stale one.
2. **A delivery log and health:** every push stored with its result, with
   totals and the common errors.
3. **An in-app inbox:** a bell listing past notifications. A missed or
   dismissed push isn't lost, and people without the app see them too.
4. **Announcements:** staff send a push to an audience. Apple (guideline
   4.5.4) allows marketing pushes only to people who opt in.

## Decision

We build all four in-house, in three steps.

### 1. Delivery log, devices, test push

- **`push_deliveries` table:** one row per push per device. It records:
  - the user, device and platform;
  - the **source**: `activity` (something happened in a workspace),
    `silent` (data-only sync, ADR-0025), `test`, or `announcement`;
  - the push type, the announcement id, and Expo's ticket id;
  - the **status** and Expo's error and message.
- **Statuses:**
  - `accepted`: Expo took it; waiting for the receipt.
  - `delivered`: the receipt says Apple or Google took it.
  - `refused`: Expo refused it at send time.
  - `gone`: the app was removed or the token expired. The device is
    forgotten, after the row is written.
  - `failed`: the receipt has another error (for example
    `InvalidCredentials`).
- **Writing the log never blocks a push.** Logging errors are caught.
- **Retention:** rows are kept for 30 days. A daily job on the push queue
  prunes them, so the table stays small without partitions.
- **Development and CI:** the `log` provider returns ticket ids and empty
  receipts, so they follow the same receipt path as production.
- **Admin → Notifications:**
  - **Health:** totals by status and platform, pushes per day, the top
    errors, devices by app version. Silent pushes are left out by default.
  - **Log:** filter by status, source, platform and user.
- **Admin → Users → user:** the user's phones, each with its last result.
  - **Send test** pushes straight away (not queued) and shows Expo's
    answer.
  - **Remove** takes a reason.
  - Both are audited (`admin.push_test`, `admin.push_device_removed`).

### 2. In-app inbox

A `notifications` table: one row per user per notification, with the
workspace (null for platform messages), the type, title, body, the path
to open, and a read time.

- `notify` writes the rows for every member it reaches, whether or not
  they have a phone, then pushes.
- The bell (web and mobile) reads `/v1/me/notifications`, and an SSE event
  updates the badge.
- The per-type settings control both the inbox and the push.
- Rows are kept for 90 days.

### 3. Push announcements

Announcements reuse email broadcasts (audience, test, schedule, the
plan-then-deliver jobs) with a `push` channel. Two new push types:

- `platform.announcement`: service messages, always on.
- `platform.news`: product news, off until the user turns it on.

Each announcement writes inbox rows for its whole audience. It pushes
only where the type is on. The report counts:

- pushes sent, delivered and failed, from `push_deliveries.broadcast_id`;
- opens, from inbox rows marked read.

A push broadcast keeps its title in `subject` and its plain text in
`body_md` (50 and 150 characters at most), and what it opens in
`push_path`. Its audience can also be the members of chosen workspaces.
Maintenance and incident notices can create one for everyone when they
start showing. Apps before 1.0.2 show these pushes, but tapping one only
opens the app.

## Consequences

- One row per push adds a write per device. It's small next to the push
  itself, and pruning keeps the table bounded.
- The log shows only what Expo reports. Whether the phone displayed the
  push (Focus modes, a disabled notification channel) stays unknown. The
  inbox's read state is the only "opened" signal.
- A test push and announcements without a workspace need the mobile app to
  accept pushes with no workspace. That ships with the announcements, in
  app version 1.0.2.
- We don't use a hosted service such as OneSignal or Braze. That means no
  new vendor, no user data leaving Billleaf, and no per-user pricing. In
  exchange we have no A/B tests and no delivery-time optimisation; we can
  add them if they're ever needed.
