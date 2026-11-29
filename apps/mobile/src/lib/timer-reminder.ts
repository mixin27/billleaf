import type { TimeEntry } from "@workspace/contracts"
import * as Notifications from "expo-notifications"
import * as SecureStore from "expo-secure-store"
import { Alert, Platform } from "react-native"

import { reminderAt, reminderBody } from "@/lib/reminder-schedule"

const ID = "running-timer"
const CHANNEL = "timer"
export const STOP_ACTION = "stop"

export type ReminderData = {
  entryId: string
  workspace: { id: string; slug: string; name: string }
}

// Show it even while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
})

let ready: Promise<void> | null = null
/** The Android channel and the "Stop timer" button, set up once. */
function setUp() {
  ready ??= (async () => {
    if (Platform.OS === "android")
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: "Timer reminders",
        description: "When a timer has been running for a long time",
        importance: Notifications.AndroidImportance.HIGH,
      })
    await Notifications.setNotificationCategoryAsync(ID, [
      {
        identifier: STOP_ACTION,
        buttonTitle: "Stop timer",
        // Stopping needs the app (and its session), so open it.
        options: { opensAppToForeground: true },
      },
    ])
  })().catch((e) => {
    ready = null
    throw e
  })
  return ready
}

/** Ask once; after a "no" we stay quiet (the OS won't ask again). */
async function allowed() {
  const current = await Notifications.getPermissionsAsync()
  if (current.granted) return true
  if (!current.canAskAgain) return false
  return (await Notifications.requestPermissionsAsync()).granted
}

/**
 * Whether Billleaf may show notifications, asking once if it hasn't yet
 * (after creating the channel, which Android 13+ needs before it asks).
 */
export async function notificationsAllowed() {
  await setUp()
  return allowed()
}

const ASKED_EXACT = "billleaf.exact-alarm-asked"

/**
 * Android 12+ may deliver an inexact alarm up to 3/4 of the wait late:
 * hours, for an 8-hour reminder. Exact alarms need "Alarms & reminders",
 * which is off by default from Android 14, so ask once (with a reason)
 * and otherwise make do with the late one.
 */
async function askForExactAlarms() {
  if (Platform.OS !== "android") return
  if ((await Notifications.getExactAlarmPermissionsAsync()).granted) return
  if (await SecureStore.getItemAsync(ASKED_EXACT)) return
  await SecureStore.setItemAsync(ASKED_EXACT, "1")
  const open = await new Promise<boolean>((resolve) =>
    Alert.alert(
      "Get timer reminders on time?",
      "Without permission to set alarms, Android can show Billleaf's reminder hours late. On the next screen, turn on “Allow setting alarms and reminders”.",
      [
        { text: "Not now", style: "cancel", onPress: () => resolve(false) },
        { text: "Open settings", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) }
    )
  )
  // Resolves when you come back from the settings screen.
  if (open) await Notifications.requestExactAlarmPermissionsAsync()
}

const cancelNow = () =>
  Notifications.cancelScheduledNotificationAsync(ID).catch(() => {})

let queue: Promise<void> = Promise.resolve()
let latest = 0

/** Remove the reminder (sign out, no time tracking); wins over any sync. */
export function cancelTimerReminder() {
  ++latest
  queue = queue.then(cancelNow, cancelNow)
  return queue
}

/**
 * One reminder at most, for the running timer in the active workspace,
 * `hours` after it started (`null`: none): replaced when the timer or the
 * setting changes, removed when it stops. A timer that's already past the
 * mark gets none (you're looking at it).
 *
 * Calls run one at a time, and a newer call wins: a sync still waiting on
 * a permission prompt doesn't schedule once the timer has stopped.
 */
export function syncTimerReminder(
  entry: TimeEntry | null,
  workspace: ReminderData["workspace"],
  hours: number | null
) {
  const mine = ++latest
  const run = () => sync(mine, entry, workspace, hours)
  queue = queue.then(run, run)
  return queue
}

async function sync(
  mine: number,
  entry: TimeEntry | null,
  workspace: ReminderData["workspace"],
  hours: number | null
) {
  if (mine !== latest) return
  await cancelNow()
  const at = entry && hours && reminderAt(entry, hours)
  if (!at || at <= Date.now() + 5_000) return
  // The channel first: Android 13+ only shows the permission prompt once
  // the app has a notification channel.
  await setUp()
  if (!(await allowed())) return
  await askForExactAlarms().catch(() => {})
  if (mine !== latest) return
  await Notifications.scheduleNotificationAsync({
    identifier: ID,
    content: {
      title: "Is your timer still running?",
      body: reminderBody(entry, hours!),
      data: { entryId: entry.id, workspace } satisfies ReminderData,
      categoryIdentifier: ID,
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: at,
      channelId: CHANNEL,
    },
  })
}
