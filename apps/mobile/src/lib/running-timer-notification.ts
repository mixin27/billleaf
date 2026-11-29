import type { TimeEntry } from "@workspace/contracts"
import { Platform } from "react-native"

import { RunningTimer } from "../../modules/running-timer"

/**
 * The running timer outside the app: an ongoing notification on Android, a
 * Live Activity (Lock Screen and Dynamic Island) on iOS. Both show what
 * you're doing, the project, a clock the system counts itself, and Stop.
 * Tapping it opens the timer screen; Stop opens it with `?stop=<entry id>`.
 */

type Entry = Pick<
  TimeEntry,
  "id" | "description" | "projectName" | "taskTitle" | "startedAt"
>

export const TIMER_URL = "billleaf://timer"

/** What the notification says for a running entry. */
export function timerNotificationContent(e: Entry) {
  const description = e.description?.trim()
  return {
    title: description || "No description",
    text:
      [e.projectName, e.taskTitle].filter(Boolean).join(": ") || "No project",
    startedAt: new Date(e.startedAt).getTime(),
    openUrl: TIMER_URL,
    stopUrl: `${TIMER_URL}?stop=${encodeURIComponent(e.id)}`,
  }
}

export const available =
  (Platform.OS === "android" || Platform.OS === "ios") && RunningTimer !== null

let shown: string | null = null

/** Show (or update) the notification for this entry; skips repeats. */
export function showRunningTimer(e: Entry): boolean {
  if (!available) return false
  const content = timerNotificationContent(e)
  const key = JSON.stringify(content)
  if (key === shown) return true
  const ok = RunningTimer!.show({
    ...content,
    stopLabel: "Stop timer",
    publicTitle: "Timer running",
    channelName: "Running timer",
    channelDescription: "Shows the timer while it runs, with a Stop button",
    color: "#15803D",
  })
  shown = ok ? key : null
  return ok
}

export function hideRunningTimer() {
  if (!available) return
  shown = null
  RunningTimer!.hide()
}
