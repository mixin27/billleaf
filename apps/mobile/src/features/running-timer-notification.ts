import * as React from "react"
import { Platform } from "react-native"

import { useMe } from "@/features/me"
import { canTrackTime, useRunningTimer } from "@/features/time"
import {
  available,
  hideRunningTimer,
  showRunningTimer,
} from "@/lib/running-timer-notification"
import { notificationsAllowed } from "@/lib/timer-reminder"
import {
  useReminderSettings,
  useReminderSettingsHydrated,
} from "@/stores/reminder-settings"

/**
 * Keeps the running-timer notification (Android) or Live Activity (iOS) in
 * step with the timer, wherever it was started: shown while one runs,
 * updated when its details change, removed when it stops. A timer started
 * or stopped on another device arrives through the live stream while the
 * app is open, and a silent push (timer-push-task) while it isn't.
 */
export function useRunningTimerNotification() {
  const me = useMe()
  const canTrack = canTrackTime(me.data)
  const running = useRunningTimer(canTrack && available)
  const on = useReminderSettings((s) => s.showRunning)
  const hydrated = useReminderSettingsHydrated()

  React.useEffect(() => {
    if (!available || !me.data || !hydrated) return
    if (!canTrack || !on) return hideRunningTimer()
    const entry = running.data
    if (entry === undefined) return // Not loaded yet: leave it as it is.
    if (!entry) return hideRunningTimer()
    if (showRunningTimer(entry) || Platform.OS !== "android") return
    // Notifications are off: ask once, then try again. (iOS has no prompt
    // for Live Activities; they're on unless turned off in Settings.)
    let live = true
    void notificationsAllowed()
      .then((ok) => {
        if (ok && live) showRunningTimer(entry)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [me.data, canTrack, on, hydrated, running.data])
}
