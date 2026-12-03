import { useQueryClient } from "@tanstack/react-query"
import * as React from "react"
import { AppState, StyleSheet, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { Button, IconTile, Text } from "@/components/ui"
import { Space } from "@/constants/theme"
import { openStatusPage, useStatusUrl } from "@/features/status"
import { useTheme } from "@/hooks/use-theme"
import { api } from "@/lib/api"
import { useMaintenanceStore } from "@/lib/maintenance"

const RETRY_MS = 30_000

function untilLabel(until: string | null) {
  if (!until) return null
  const d = new Date(until)
  if (Number.isNaN(d.getTime())) return null
  return new Intl.DateTimeFormat(undefined, {
    ...(d.toDateString() === new Date().toDateString()
      ? {}
      : { weekday: "short", day: "numeric", month: "short" }),
    hour: "numeric",
    minute: "2-digit",
  }).format(d)
}

/**
 * Covers the app while the API answers 503 `maintenance`. Checks again
 * every 30 seconds while the app is open, and on Try again.
 */
export function MaintenanceScreen() {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const info = useMaintenanceStore((s) => s.info)
  const setInfo = useMaintenanceStore((s) => s.set)
  const queryClient = useQueryClient()
  const statusUrl = useStatusUrl()
  const [checking, setChecking] = React.useState(false)

  const check = React.useCallback(async () => {
    setChecking(true)
    try {
      const { data } = await api.GET("/v1/public/status")
      if (data && !data.maintenance.on) {
        setInfo(null)
        await queryClient.invalidateQueries()
      }
    } catch {
      // Still unreachable.
    } finally {
      setChecking(false)
    }
  }, [queryClient, setInfo])

  React.useEffect(() => {
    if (!info) return
    const id = setInterval(() => {
      if (AppState.currentState === "active") void check()
    }, RETRY_MS)
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void check()
    })
    return () => {
      clearInterval(id)
      sub.remove()
    }
  }, [info, check])

  if (!info) return null
  const until = untilLabel(info.until)
  return (
    <View
      accessibilityViewIsModal
      style={[
        StyleSheet.absoluteFill,
        styles.screen,
        {
          backgroundColor: t.canvas,
          paddingTop: insets.top + Space[6],
          paddingBottom: insets.bottom + Space[6],
        },
      ]}
    >
      <IconTile icon="settings" tone="primary" size={64} />
      <Text variant="title" style={styles.center} accessibilityRole="header">
        Down for maintenance
      </Text>
      <Text variant="body" tone="muted" style={styles.center}>
        {info.message ||
          "Billleaf is being updated. Your data is safe; nothing is lost."}
      </Text>
      {until ? (
        <Text variant="callout" tone="muted" style={styles.center}>
          We expect to be back by {until}.
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button
          title={checking ? "Checking…" : "Try again"}
          icon="refresh"
          disabled={checking}
          onPress={() => void check()}
        />
        {statusUrl ? (
          <Button
            title="Status page"
            icon="external"
            variant="ghost"
            onPress={() => openStatusPage(statusUrl)}
          />
        ) : null}
      </View>
      <Text variant="caption" tone="subtle" style={styles.center}>
        This screen checks again every 30 seconds.
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: {
    zIndex: 100,
    alignItems: "center",
    justifyContent: "center",
    gap: Space[3],
    paddingHorizontal: Space[6],
  },
  center: { textAlign: "center" },
  actions: { alignSelf: "stretch", gap: Space[2], marginTop: Space[3] },
})
