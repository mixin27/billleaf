import { type NotificationSettings, type PushType } from "@workspace/contracts"
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query"
import * as Notifications from "expo-notifications"
import { router } from "expo-router"
import * as React from "react"
import { Alert, AppState } from "react-native"

import { markRead } from "@/features/inbox"
import { useWorkspaces } from "@/features/workspaces"
import { api, errorMessage, unwrap } from "@/lib/api"
import { isPushData, onPushTokenChange, registerForPush } from "@/lib/push"
import { timerPushData } from "@/features/timer-push-task"
import { type ReminderData, STOP_ACTION } from "@/lib/timer-reminder"
import { useOpenStore } from "@/stores/open-store"
import { useWorkspaceStore } from "@/stores/workspace-store"

/** Yours, not the workspace's: the same on every phone and workspace. */
const settingsKey = ["notification-settings"] as const

export function useNotificationSettings() {
  return useQuery({
    queryKey: settingsKey,
    queryFn: () => unwrap(api.GET("/v1/me/notification-settings")),
  })
}

/** Flips one type at once; puts it back if the API says no. */
export function useSetNotificationSetting() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { type: PushType; enabled: boolean }) =>
      unwrap(api.PUT("/v1/me/notification-settings", { body })),
    onMutate: async ({ type, enabled }) => {
      await qc.cancelQueries({ queryKey: settingsKey })
      const before = qc.getQueryData<NotificationSettings>(settingsKey)
      if (before)
        qc.setQueryData<NotificationSettings>(settingsKey, {
          items: before.items.map((i) =>
            i.type === type ? { ...i, enabled } : i
          ),
        })
      return { before }
    },
    onError: (e, _v, c) => {
      if (c?.before) qc.setQueryData(settingsKey, c.before)
      Alert.alert("Couldn't change the setting", errorMessage(e))
    },
    onSuccess: (data) => qc.setQueryData(settingsKey, data),
  })
}

/**
 * Signed in: give Billleaf this phone's push token if notifications are
 * already allowed (asking is the Account screen's job), again when you
 * come back to the app (you may have allowed them in Settings), and
 * whenever the OS rotates the token.
 */
export function usePushRegistration() {
  React.useEffect(() => {
    const quietly = () => void registerForPush().catch(() => {})
    quietly()
    const app = AppState.addEventListener("change", (s) => {
      if (s === "active") quietly()
    })
    const token = onPushTokenChange()
    return () => {
      app.remove()
      token()
    }
  }, [])
}

/** What each push changes, so lists on screen catch up. */
const REFRESH: Record<PushType, string[]> = {
  "quote.answered": ["quotes", "dashboard"],
  "contract.signed": ["contracts"],
  "payment.received": ["invoices", "payments", "dashboard", "clients"],
  "timesheet.submitted": ["time"],
  "timesheet.reviewed": ["time"],
  "portfolio.inquiry": ["portfolio"],
  "portfolio.testimonial": ["portfolio"],
  // The inbox catches up from the live stream.
  "platform.news": [],
  "platform.announcement": [],
}

function refresh(qc: QueryClient, type: PushType) {
  return Promise.all(
    (REFRESH[type] ?? []).map((k) => qc.invalidateQueries({ queryKey: [k] }))
  )
}

/** A push that arrives while the app is open refreshes what it's about. */
export function useForegroundPushRefresh() {
  const qc = useQueryClient()
  React.useEffect(() => {
    const sub = Notifications.addNotificationReceivedListener((n) => {
      const data = n.request.content.data
      if (isPushData(data)) void refresh(qc, data.type)
      // The timer moved on another device (the live stream usually got
      // there first).
      const timer = timerPushData(data)
      if (timer)
        void qc.invalidateQueries({
          queryKey: ["time", timer.workspaceId, "running"],
        })
    })
    return () => sub.remove()
  }, [qc])
}

/**
 * A tap on a notification: a push opens what it's about, the timer
 * reminder opens the timer (or stops it with "Stop timer").
 * Both switch to the workspace they belong to first. Mounted with or
 * without an active workspace: the screen opens once the switch is in.
 */
export function useNotificationResponse() {
  const qc = useQueryClient()
  const workspaces = useWorkspaces()
  const active = useWorkspaceStore((s) => s.workspace?.id)
  const response = Notifications.useLastNotificationResponse()
  const handled = React.useRef<string | null>(null)
  const pending = useOpenStore((s) => s.pending)
  const setPending = useOpenStore((s) => s.open)

  // Open the screen once the right workspace is active (the screens are
  // only there with one). Inbox taps (useOpenNotification) come here too.
  React.useEffect(() => {
    if (!pending || active !== pending.workspaceId) return
    useOpenStore.getState().clear()
    // Tabs are navigated to (not stacked); "/time?week=…" too.
    if (pending.path === "/" || pending.path.split("?")[0] === "/time")
      router.navigate(pending.path as never)
    else router.push(pending.path as never)
  }, [pending, active])

  React.useEffect(() => {
    const data = response?.notification.request.content.data as
      (Partial<ReminderData> & Record<string, unknown>) | undefined
    if (!response || !data) return
    const key = `${response.notification.request.identifier}:${response.notification.date}:${response.actionIdentifier}`

    // Billleaf's own (no workspace): open it in whichever one is active,
    // or the inbox when it says nowhere.
    if (data.workspace === null && isPushData(data)) {
      if (!active || handled.current === key) return
      handled.current = key
      Notifications.clearLastNotificationResponse()
      if (typeof data.notificationId === "string")
        void markRead(qc, data.notificationId)
      return setPending(active, data.path ?? "/notifications")
    }

    if (!data.workspace) return
    // Wait for the membership list before switching workspace.
    if (!workspaces.data) return
    if (handled.current === key) return
    handled.current = key
    Notifications.clearLastNotificationResponse()

    const target = workspaces.data.find((w) => w.id === data.workspace!.id)
    if (!target) return // You've left that workspace since.
    const store = useWorkspaceStore.getState()
    if (store.workspace?.id !== target.id) store.setWorkspace(target)
    const open = (path: string) => setPending(target.id, path)

    if (isPushData(data)) {
      void refresh(qc, data.type)
      // Opened from the push: its inbox row is read too (ADR-0031).
      if (typeof data.notificationId === "string")
        void markRead(qc, data.notificationId)
      return open(data.path ?? "/")
    }

    const { entryId } = data
    if (!entryId) return
    if (response.actionIdentifier !== STOP_ACTION) return open("/timer")

    void (async () => {
      try {
        // Only the timer the reminder was about (not one started since).
        const { entry } = await unwrap(api.GET("/v1/time-entries/running"))
        if (entry?.id === entryId)
          await unwrap(
            api.POST("/v1/time-entries/stop", { body: { id: entryId } })
          )
        else Alert.alert("Timer already stopped", "Nothing is running now.")
      } catch (e) {
        Alert.alert("Couldn't stop the timer", errorMessage(e))
      }
      await Promise.all(
        ["time", "dashboard", "invoices"].map((k) =>
          qc.invalidateQueries({ queryKey: [k] })
        )
      )
      open("/time")
    })()
  }, [response, workspaces.data, active, qc])
}
