# Billleaf mobile (Expo)

iOS and Android app, Expo **SDK 58** (React Native 0.88.1, React 19.3.0), expo-router, scaffolded with the official `create-expo-app` (default template, demo removed). Decisions: [ADR-0017](../../docs/adr/0017-mobile-app-expo-native-auth.md).

## Run it

```bash
pnpm infra:up && pnpm dev            # API :4000 and web :3000 (from the repo root)
pnpm --filter mobile ios              # build and open in the iOS simulator (Xcode)
pnpm --filter mobile android          # Android emulator (Android Studio)
pnpm --filter mobile start            # Metro only, once the app is installed
```

The first `ios` run generates `ios/` (gitignored), installs CocoaPods and builds with Xcode; later runs are quick. Later runs don't regenerate `ios/` or `android/`, so after a change to `app.json` plugins or permissions (a new native module's config, icons, Android permissions), run `npx expo prebuild` (add `--clean` to start over) before the next `ios` or `android` build, or the change won't be in the app. Sign in with an account made on the web (sign-up and email verification stay on the web).

- The simulator reaches your Mac at `localhost`; the Android emulator at `10.0.2.2`. For a real phone, set `EXPO_PUBLIC_API_URL` / `EXPO_PUBLIC_WEB_URL` in `.env` to your computer's LAN address (see `.env.example`).
- These are debug builds (Metro serves the JS). Expo Go isn't used: the app's scheme is `billleaf://`, which the API trusts; Expo Go would need `exp://**` in the API's `TRUSTED_ORIGINS`.
- `expo-dev-client` isn't installed: its 58.0.x launcher doesn't compile with Xcode 27.0 (`axisBehavior` is missing from the iOS 27.0 SDK). Add it back once a fixed release is out.

## Android release signing

Local release builds (`cd android && ./gradlew assembleRelease`, or `bundleRelease` for Play) are signed with the Billleaf **upload key** when Gradle can see these properties, normally in `~/.gradle/gradle.properties` (never in the repo):

```properties
BILLLEAF_UPLOAD_STORE_FILE=/absolute/path/to/billleaf-upload.jks
BILLLEAF_UPLOAD_KEY_ALIAS=billleaf-upload
BILLLEAF_UPLOAD_STORE_PASSWORD=…
BILLLEAF_UPLOAD_KEY_PASSWORD=…
```

`plugins/with-release-signing.js` writes the `release` signing config into `android/app/build.gradle` on every `expo prebuild`; without the properties, release builds fall back to the debug key. Check a build with `$ANDROID_HOME/build-tools/<version>/apksigner verify --print-certs app-release.apk`. Keep the `.jks` and its password backed up (a password manager): an installed app only updates from an APK signed with the same key, and on Google Play (with Play App Signing on) a lost upload key has to be reset through Play Console support. EAS Build ignores all this and signs with the credentials EAS holds; to use the same key there, upload the `.jks` with `eas credentials`.

## iOS App Store signing

Made by hand in the Apple Developer portal (team `J3T5Q8M599`), so nobody has to sign in to Xcode. Everything lives outside the repo, in `~/billleaf-ios-signing/`; keep a copy of that folder and the `.p12` password in a password manager.

| Portal item                             | Name                                                                         | For                                        |
| --------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------ |
| Apple Distribution certificate          | (from `distribution.csr`, made with openssl; private key `distribution.key`) | both targets, valid to Dec 2027            |
| App ID `com.billleaf.app`               | Billleaf                                                                     | Push Notifications                         |
| App ID `com.billleaf.app.timeractivity` | Billleaf Timer Activity                                                      | the Live Activity widget (no capabilities) |
| App Store profile                       | Billleaf App Store                                                           | `com.billleaf.app`                         |
| App Store profile                       | Billleaf Timer App Store                                                     | `com.billleaf.app.timeractivity`           |
| APNs key (`.p8`)                        | Billleaf APNs                                                                | push (Sandbox & Production, team scoped)   |

EAS production builds use these files (`eas.json` → `production.ios.credentialsSource: "local"`) through `apps/mobile/credentials.json`, which is gitignored; copy `credentials.example.json` and fill in the paths and the `.p12` password. The keys `Billleaf` and `TimerActivity` are the Xcode target names. EAS uploads only files git tracks, so the gitignored `.env` never reaches the build server: the production profile sets `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_WEB_URL` itself. To make the `.p12` from the certificate and key (it asks for an export password):

```bash
cd ~/billleaf-ios-signing && openssl pkcs12 -export -legacy -inkey distribution.key -in distribution.pem -name "Billleaf Distribution" -out distribution.p12
```

(`distribution.pem` is `distribution.cer` converted: `openssl x509 -inform DER -in distribution.cer -out distribution.pem`.) `-legacy` keeps the `.p12` readable by Apple's tools. The profiles expire in Dec 2027 with the certificate: renew both, then update `credentials.json`. Adding a capability to an App ID makes its profile invalid; regenerate and download it again.

### Submitting to App Store Connect

`eas submit` uploads with an App Store Connect API key (team key `Billleaf EAS Submit`, App Manager), so no Apple ID login is needed. The submit profile in `eas.json` names the app (`ascAppId` 6841449930), the key id and issuer, and reads the key from `apps/mobile/asc-api-key.p8`, which is gitignored: copy the `.p8` there from `~/billleaf-ios-signing/`. Then, from `apps/mobile`:

```bash
npx eas-cli@latest build -p ios --profile production
```

```bash
npx eas-cli@latest submit -p ios --profile production --latest
```

The build lands in TestFlight once Apple finishes processing (5 to 30 minutes), in the internal group "Team (Expo)" that EAS made.

## Push notifications setup

Push delivery needs an Expo project and Apple and Google credentials. The app builds and runs without them; it just can't get a push token. One-time setup:

1. **Expo project.** Create a free account at expo.dev, then from `apps/mobile` run `npx eas-cli@latest login` and `npx eas-cli@latest init`. That writes `extra.eas.projectId` (and `owner`) into `app.json`: commit it.
2. **Android (FCM).** In the Firebase console, add an Android app with package `com.billleaf.app` and download `google-services.json` into `apps/mobile/` (it's gitignored). `app.config.js` adds it to the build when the file is there (on EAS Build, upload it as a file environment variable named `GOOGLE_SERVICES_JSON`). Then upload an FCM V1 service-account key to Expo: `npx eas-cli@latest credentials` → Android → Google Service Account → "Push Notifications (FCM V1)". Test on an emulator with a **Google Play** system image.
3. **iOS (APNs).** Needs the Apple Developer Program. Upload the `Billleaf APNs` key (see iOS App Store signing): `npx eas-cli@latest credentials` → iOS → Push Notifications → use an existing key, with its Key ID and the team ID. Pushes reach a real iPhone; the simulator only gets them with `xcrun simctl push` (below).
4. **Server.** Set `PUSH_PROVIDER=expo` on the API worker, and `EXPO_ACCESS_TOKEN` if you turned on "enhanced push security" for the project. Locally `PUSH_PROVIDER=log` (the default) writes each push to the worker's log instead.

After changing `app.json` or adding the Firebase file, run `npx expo prebuild --clean` and rebuild, then check the emulator got the new build (`expo run:android` can build and still fail to install). The emulator needs internet for Firebase: if the app says notifications are on but no token reaches the API, and `adb shell ping firebaseinstallations.googleapis.com` says "unknown host", start the emulator with `-dns-server 8.8.8.8`.

To try tap handling in the iOS simulator without any of that, send a payload shaped like the API's (`Simulator Target Bundle` is the app id):

```bash
xcrun simctl push booted com.billleaf.app push.apns
```

```json
{
  "Simulator Target Bundle": "com.billleaf.app",
  "aps": {
    "alert": {
      "title": "Northwind accepted QUO-0001",
      "body": "$480.00 · Care plan"
    }
  },
  "body": {
    "type": "quote.answered",
    "path": "/quote/<id>",
    "workspace": { "id": "<id>", "slug": "<slug>", "name": "<name>" }
  }
}
```

expo-notifications reads a remote notification's `data` from the payload's `body` key, which is where Expo's service puts it.

## How it talks to the API

- `src/lib/auth-client.ts`: Better Auth with `@better-auth/expo/client`. The session cookie is stored in the keychain (expo-secure-store) and sent with `expo-origin: billleaf://`.
- `src/lib/api.ts`: the shared typed client (`@workspace/api-client`) with `credentials: "omit"`, the stored `Cookie`, and `X-Workspace-Id`. `ApiError` / `unwrap` / `errorMessage` match the web app.
- `src/stores/workspace-store.ts`: the active workspace (zustand, persisted in SecureStore). `app/(app)/_layout.tsx` checks it against your memberships on launch and sends you to the picker without one.
- `src/features/*`: TanStack Query hooks per screen (workspaces, `/v1/me`, dashboard, time). Query keys include the workspace id; `features/time.ts` uses the web's `timeKeys` shape.
- `src/app/(app)/(tabs)`: native tabs (Home, Time, Invoices, Clients, Expenses), each hidden without its permission. Clients holds projects too, behind a Clients / Projects switch (a sixth tab would go under **More** on iPhone). `project-picker.tsx` is a modal that sets the running timer's project, or the next one's via `stores/timer-draft.ts`.
- Expenses: `src/lib/receipt-photo.ts` takes or picks a photo (`expo-image-picker`) and re-saves it as a JPEG of at most 2000px (`expo-image-manipulator`; iPhones shoot HEIC, which the API rejects). `features/expenses.ts` creates the expense, then PUTs the photo as multipart with `fetch` and `apiHeaders()`. Expo's fetch only takes Blob-like parts, so the photo goes in as an `expo-file-system` `File` (React Native's `{ uri, name, type }` parts fail with "Unsupported FormDataPart implementation"). `lib/amount.ts` reads a decimal-pad comma as the decimal point.
- Invoices: `features/invoices.ts` mirrors the web's `["invoices", ws, …]` keys. The **Unpaid** filter is three list queries (overdue, partly paid, open) because the API filters one status at a time; `useInvoiceFilter` (zustand) lets Home open the list on a filter. `invoice/[id].tsx` is a pushed screen; `payment-new.tsx` records a payment. The PDF needs the session, so `shareInvoicePdf` downloads it with `File.downloadFileAsync` and `apiHeaders()` into the cache and opens the share sheet (`expo-sharing`). `send.tsx` (modal, `?kind=invoice|receipt&invoiceId=&paymentId=`) emails an invoice or a receipt: **To** starts as `defaultRecipient()` from `features/clients.ts` (the API's own fallback: primary contact, client email, any contact), and a client with no address can have the typed one saved (`PATCH /v1/clients/{id}`, needs `client.update`).
- Quotes: the Invoices tab has an **Invoices / Quotes** switch (a small zustand store keeps it). `features/quotes.ts` uses the web's `["quotes", ws, …]` keys; `quote/[id].tsx` marks a draft as sent (`POST /v1/quotes/{id}/send`), records accepted/declined, emails through `send.tsx` (`kind=quote`, `POST /v1/quotes/{id}/email`), shares the PDF, and turns an accepted quote into a draft invoice (`/v1/invoices/from-quote/{id}`) or a project (`/v1/projects/from-quote/{id}`). `lib/quote-status.ts` reads a sent quote past `validUntil` as Expired. `components/line-items.tsx` (lines and totals) is shared with the invoice screen.
- Clients: `(tabs)/clients.tsx` lists active clients (`useClients`, search debounced, first 100 by name); `client/[id].tsx` is a pushed screen with Call/Email (`Linking`: `tel:`, `mailto:`, Maps for the address), contacts, details and the client's invoices. `useClientInvoices` in `features/invoices.ts` is the three unpaid statuses plus the latest ten, filtered by `clientId`, so payments refresh it. `components/invoice-row.tsx` is the invoice row both lists use; `Section` (in `ui.tsx`) is the titled card. The invoice screen's client name links to the client (with `client.read`).
- Projects: `features/projects.ts` uses the web's `["projects", ws, …]` keys; the time summary lives under `["time", ws, "summary", id]` so starting, stopping or logging time refreshes it. `project/[id].tsx` starts a timer on the project (`POST /v1/time-entries/start`, which stops any running one; the app asks first), shows time and budget, and creates a draft from unbilled time (`POST /v1/invoices/from-time`). `components/project-row.tsx` is the row in the Projects list and on a client. `components/project-tasks.tsx` is the project's task list: ticking and moving use `PATCH …/tasks/{taskId}` with `status` only (the API puts the task at the end of its new column), updated in the cache at once and put back on error; adding posts to `…/tasks`; both need `project.update`. A task's timer starts with `taskId`. The Clients / Projects choice lives in a small zustand store, so the tab keeps it.
- Date and time-zone helpers (`weekStart`, `addDays`, `parseDuration`, `zonedParts`, `zonedToUtc`, `hhmm`, `parseHhmm`) come from `@workspace/contracts` (`common/dates.ts`), shared with the web.
- `app/(app)/entry-edit.tsx`: log new time (no `id`; `?date=` pre-fills the day) or edit or delete an entry. There's no single-entry GET, so it reads the entry from the cached time list (`useCachedEntry`).
- Tests: `pnpm --filter mobile test` (Vitest) covers the pure modules in `src/lib` only (`clock`, `amount`, `api-error`, `format`, `reminder-schedule`); no React Native runtime.
- Timer reminder: `features/timer-reminder.ts` (mounted in `app/(app)/_layout.tsx`) watches the running timer and keeps one local notification (`expo-notifications`, id `running-timer`) scheduled some hours after its start (`lib/reminder-schedule.ts`; 4, 6, 8 or 10, or off, picked under **Timer reminder** on the Account screen and kept in `stores/reminder-settings.ts`, SecureStore, default 8); it's replaced when the timer or the setting changes and removed when it stops. `syncTimerReminder` and `cancelTimerReminder` run one at a time and the latest call wins, so a sync waiting on a permission prompt can't schedule after the timer stopped. A timer started on the web is picked up when the app next fetches it (the reminder is local, not a push). The notification's **Stop timer** action opens the app, checks the running timer is still the same entry, then stops it. On Android it declares `SCHEDULE_EXACT_ALARM` and asks once (`askForExactAlarms`, remembered in SecureStore) to open the "Alarms & reminders" setting: without it expo-notifications falls back to an inexact alarm, which Android may deliver up to ¾ of the wait late (hours, for 8 hours). The Android status bar icon is `packages/brand/assets/notification-icon-96.png`.
- Timesheet approvals: `features/approvals.ts` (keys under `["time", ws, "approvals", …]`, so a time refresh covers them). With `time.approve` and approvals on (`list.enabled`), the Time tab's top card shows the waiting count and opens `approvals.tsx` (Waiting / Approved / Sent back / All). `approval/[id].tsx` loads one week (`GET /v1/timesheet-approvals/{id}`, which a "timesheet submitted" push opens) and the member's week (`GET /v1/time/timesheet?week=&memberId=`), shown by project and by day, with Approve (note optional), Send back and Reopen (note of 3+ characters). Your own week: `WeekCard` on the Time tab (under the day's entries) reads `useMyWeek(day)` (`GET /v1/time/timesheet?week=`, the week the shown day is in) and offers Submit / Withdraw / Submit again (`useWeekSubmission`); it's hidden unless `approvalsEnabled`. Pull to refresh on the Time tab invalidates everything under `"time"`.
- `app/(app)/account.tsx` (pushed from the initials button on Home): who's signed in, the workspace and plan with **Switch**, the timer reminder setting, a link to the web account page (`WEB_URL/{slug}/account`), and Sign out (asks first). The Time tab keeps a one-line link to the reminder setting. `initials()` is in `lib/format.ts`.
- Push notifications ([ADR-0018](../../docs/adr/0018-push-notifications-expo.md)): the API decides who gets what and sends through Expo's push service; the app only registers. `lib/push.ts` gets the Expo push token (`getExpoPushTokenAsync` with the EAS project id from `app.json`) and `POST`s it to `/v1/me/push-devices`, once per launch, remembering it in SecureStore so `signOut()` can `DELETE` it first (the route needs the session). The Android channel is `activity`, which the API sends on. `features/notifications.ts`: `usePushRegistration` (mounted in `app/(app)/_layout.tsx` whenever you're signed in) registers quietly if notifications are already allowed, again when the app comes back to the foreground, and when the OS rotates the token; it never shows the system prompt. That's asked from **Turn on notifications** on the Account screen (`components/notification-settings.tsx`), which also has one switch per kind (`GET`/`PUT /v1/me/notification-settings`, saved per user on the server, changed optimistically). `useNotificationResponse` handles every notification tap: a push's `data` is `{ type, path, workspace }` (`/time?week=…` for your own reviewed week: tabs are navigated to, and the Time tab reads `?week=` once, then clears it), the timer reminder's `{ entryId, workspace }`; it switches to that workspace, then opens `path` (or Home) once the switch is in. `useForegroundPushRefresh` invalidates the queries a push is about when it arrives while the app is open. Without an EAS project id the app works and the Account screen says the build isn't set up for push.
- `src/lib/session.ts`: `signOut()` removes this phone's push token, then clears the session, the workspace, the query cache and the timer reminder.
- `src/lib/query-client.ts`: TanStack Query; refetches when the app returns to the foreground.

## Layout

| Path                     | What                                                                                           |
| ------------------------ | ---------------------------------------------------------------------------------------------- |
| `src/app`                | Routes (expo-router). `sign-in` when signed out, `(app)/…` when signed in (`Stack.Protected`). |
| `src/components/ui/`     | The design system's components (`import … from "@/components/ui"`); see below.                 |
| `src/constants/theme.ts` | Tokens: colours (light/dark), spacing, radius, the Inter type scale. Plain `StyleSheet`.       |
| `src/lib`                | Config, auth, API and query clients.                                                           |
| `modules/`               | Local Expo modules (autolinked): `running-timer`, the timer outside the app (Android, iOS).    |
| `targets/`               | Apple targets (`@bacons/apple-targets`): `timer-activity`, the timer's Live Activity widget.   |

Brand icon and splash come from `packages/brand/assets` (see `app.json`).

### Design system

The redesign proposal (CashBook-style, on the Billleaf brand) is the reference for screens: flat lists, green for cash in and red for cash out, one primary action per screen, toasts for results.

- **Tokens** (`constants/theme.ts`): `canvas` is the page and `surface` the cards, rows, bars and sheets on it; `in*` / `out*` for money directions (and `out*` for errors and destructive actions); text on a fill uses its `on*` colour. Spacing is `Space[n]` (4-point), type is `Text variant=…` (Inter). `pnpm --filter mobile test` fails on a raw colour in `src/app` or `src/components` (`scripts/check-colours.mjs`).
- **Fonts**: Inter is embedded at build time by the `expo-font` plugin in `app.json` (one `Inter` family on Android with four weights); `font(weight)` in `theme.ts` sets it.
- **Icons**: Hugeicons, the set the web uses, through `<Icon name=…>`. Only the icons listed in `scripts/icons.mjs` are bundled: add one there and run `pnpm --filter mobile icons`.
- **Components** (`components/ui/`): `Text`, `Icon`, `Button` (primary · secondary · tonal · danger · ghost · in · out), `IconButton`, `Chip`, `SegmentedControl`, `ListGroup` + `ListItem`, `SectionHeader`, `KeyValue`, `Card`, `Badge`, `Amount`, `Avatar`, `TextField`, `SearchField`, `MoneyInput`, `DateField` / `TimeField` (the phone's own pickers), `EmptyState`, `ErrorState`, `SkeletonRows`, `Fab`, `BottomActionBar`, `SheetHeader` / `SheetFooter`.
- **Feedback**: `toast.success("Entry added", { label: "Undo", onPress })` for results; `await confirm({ title, message, confirmLabel, destructive })` before anything that can't be undone; `showActions([...])` for a menu of choices. `haptic.*` (`lib/haptics.ts`) for touch feedback.
- **Appearance**: System / Light / Dark on the Account screen (`stores/appearance-store.ts`); `useColorScheme()` and `useTheme()` follow it.
- **Tablets**: `useBreakpoint()` is `compact` (< 600), `medium` (600–839) or `expanded` (≥ 840). Phones stay portrait; tablets rotate.

### Errors and offline

- **Messages**: `errorMessage(e)` (`lib/api-error.ts`) turns any error into plain words (offline, can't reach Billleaf, server fault, session ended, the API's own message) and never shows a raw exception; `errorKind(e)` and `isRetryable(e)` sort it. Unit tested.
- **Loading errors**: `<ErrorState error={q.error} onRetry={() => void q.refetch()} />` (`compact` inside a card), and only when there's nothing to show (`q.error && !q.data`): a failed refresh keeps what was loaded.
- **Offline**: React Query's `onlineManager` follows `expo-network` (`lib/query-client.ts`), so queries pause instead of failing and refetch when the connection is back; mutations fail at once with "You're offline". `OfflineBanner` says so once, at the top. Use `RefreshControl` from `@/components/ui` (it tells you you're offline instead of spinning).
- **Saved data**: the query cache is saved to a file (`lib/query-persist.ts`) and restored at launch, so the app opens with the last data, offline too; signing out deletes it. A cached session opens the app without waiting for the server.
- **Session ended**: a 401 with no session left signs out with a toast (`features/session-expiry.ts`).

### Navigation and the timer

- **Tabs** (`app/(app)/(tabs)/_layout.tsx`): expo-router's JS `Tabs` drawn by our own `TabBar` (`components/nav/tab-bar.tsx`): a bottom bar on phones, a side rail on tablets. Which tabs show for a role and plan is `navSlotsFor` in `lib/nav.ts` (unit tested): Home · Money · [timer] · Time · More, with Sales and Clients taking free places. Routes not on the bar (Invoices, Clients on a phone) open from **More**, which then lights up.
- **Timer**: the dock in the bar opens the full-screen `timer` route; long-press starts a blank timer. `useTimerControls()` (`features/timer-controls.ts`) has the shared start / stop-with-Undo logic.
- **Running timer outside the app**: on Android `modules/running-timer` (Kotlin) posts an ongoing, silent notification whose clock Android counts itself (`setUsesChronometer`). On iOS the same module (Swift) starts, updates and ends a Live Activity, drawn by the widget in `targets/timer-activity` (SwiftUI; `Text(timerInterval:)` ticks it). `TimerActivityAttributes.swift` is in both places and must stay identical. Run `npx expo prebuild -p ios --clean` after changing the target config. `useRunningTimerNotification()` (mounted in `app/(app)/_layout.tsx`) shows, updates and hides it with the running timer. A tap opens `billleaf://timer`; **Stop timer** opens `billleaf://timer?stop=<entry id>`, and the timer screen stops that entry only if it's still the one running. There's an on/off switch in `stores/reminder-settings.ts`.
- **Mini-player** (`components/nav/mini-player.tsx`): mounted once in `app/(app)/_layout.tsx`; while a timer runs it floats above the tab bar, or above a screen's own bottom bar, and hides on the timer and sheets (`miniPlayerPlacement` in `lib/nav.ts`). Lists add `useMiniPlayerInset()` to their bottom padding; a screen with its own bottom bar registers it with `useRegisterBottomBar()` (`BottomActionBar` does this itself).

## Checks

CI runs `lint` and `typecheck` (no `build` or `dev` script, so `turbo build` and `pnpm dev` skip the app). Run them with `pnpm --filter mobile lint` / `typecheck`.
