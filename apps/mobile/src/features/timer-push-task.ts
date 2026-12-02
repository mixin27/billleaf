import { TIMER_PUSH, type TimeEntry } from "@workspace/contracts"
import * as Notifications from "expo-notifications"
import * as TaskManager from "expo-task-manager"

import { api, unwrap } from "@/lib/api"
import { queryClient } from "@/lib/query-client"
import {
  available,
  hideRunningTimer,
  showRunningTimer,
} from "@/lib/running-timer-notification"
import { useReminderSettings } from "@/stores/reminder-settings"
import { useWorkspaceStore } from "@/stores/workspace-store"

import { timeKeys } from "./time"

/** Runs for a data-only push while the app is in the background or closed. */
export const TIMER_PUSH_TASK = "billleaf.timer-push"

type TimerPush = {
  type: typeof TIMER_PUSH
  workspaceId: string
  /** The timer running now; null when it was stopped. */
  runningId: string | null
}

/**
 * The timer push's own data, wherever the platform put it: Expo nests it
 * (as an object, or as JSON in `body` / `dataString`) under the payload.
 */
export function timerPushData(payload: unknown, depth = 0): TimerPush | null {
  if (depth > 4 || payload === null || payload === undefined) return null
  if (typeof payload === "string") {
    if (!payload.startsWith("{")) return null
    try {
      return timerPushData(JSON.parse(payload), depth + 1)
    } catch {
      return null
    }
  }
  if (typeof payload !== "object") return null
  const o = payload as Record<string, unknown>
  if (o.type === TIMER_PUSH && typeof o.workspaceId === "string")
    return {
      type: TIMER_PUSH,
      workspaceId: o.workspaceId,
      runningId: typeof o.runningId === "string" ? o.runningId : null,
    }
  for (const v of Object.values(o)) {
    const found = timerPushData(v, depth + 1)
    if (found) return found
  }
  return null
}

/**
 * The timer moved on another device: fetch it and put the running-timer
 * notification (Android) or Live Activity (iOS) in step, without opening
 * the app. Only for the workspace open on this phone.
 */
export async function syncTimerFromPush(push: TimerPush) {
  const active = useWorkspaceStore.getState().workspace?.id
  if (active && active !== push.workspaceId) return
  // Stopped: nothing to fetch, so it's gone at once even on a poor
  // connection. Started or changed: fetch it for the details.
  const entry: TimeEntry | null = push.runningId
    ? (
        await unwrap(
          api.GET("/v1/time-entries/running", {
            headers: { "x-workspace-id": push.workspaceId },
          })
        )
      ).entry
    : null
  queryClient.setQueryData(timeKeys.running(push.workspaceId), entry)
  if (!available) return
  if (!useReminderSettings.persist.hasHydrated())
    await useReminderSettings.persist.rehydrate()
  if (entry && useReminderSettings.getState().showRunning)
    showRunningTimer(entry)
  else hideRunningTimer()
}

TaskManager.defineTask(TIMER_PUSH_TASK, async ({ data, error }) => {
  if (error) return
  const push = timerPushData(data)
  if (!push) return
  try {
    await syncTimerFromPush(push)
  } catch {
    // Offline or signed out: the app catches up when it's next opened.
  }
})

/** Ask for background pushes to run TIMER_PUSH_TASK. Safe to call again. */
export function registerTimerPushTask() {
  return Notifications.registerTaskAsync(TIMER_PUSH_TASK).catch(() => {})
}
