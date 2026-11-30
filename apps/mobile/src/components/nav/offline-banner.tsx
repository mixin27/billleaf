import { onlineManager } from "@tanstack/react-query"
import * as React from "react"
import { StyleSheet, View } from "react-native"
import {
  SafeAreaInsetsContext,
  useSafeAreaInsets,
} from "react-native-safe-area-context"

import { Icon, Text } from "@/components/ui"
import { Space } from "@/constants/theme"
import { useTheme } from "@/hooks/use-theme"
import { useQueuedCount } from "@/lib/offline"

/** Whether the phone can reach the internet (see lib/query-client.ts). */
export function useOnline() {
  return React.useSyncExternalStore(
    (cb) => onlineManager.subscribe(cb),
    () => onlineManager.isOnline()
  )
}

/**
 * The app's screens, with a slim strip under the status bar while the
 * phone is offline or entries saved offline are still syncing (ADR-0020).
 * The strip takes its own room: screens below start under it (their top
 * inset is the strip's job), so it never covers a title or a button.
 */
export function SyncStatusFrame({ children }: { children: React.ReactNode }) {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const online = useOnline()
  const waiting = useQueuedCount()
  const show = !online || waiting > 0
  // Changes, not entries: a timer started and stopped offline is two.
  const entries = `${waiting} ${waiting === 1 ? "change" : "changes"}`
  const label = online
    ? `Syncing ${entries}…`
    : waiting
      ? `Offline · ${entries} waiting to sync`
      : "Offline · showing what was last loaded"
  const below = React.useMemo(() => ({ ...insets, top: 0 }), [insets])

  return (
    <View style={styles.flex}>
      {show ? (
        <View
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={[
            styles.strip,
            {
              paddingTop: insets.top + Space[1],
              backgroundColor: online ? t.primarySoft : t.surfaceMuted,
              borderBottomColor: t.border,
            },
          ]}
        >
          <Icon
            name={online ? "cloudUpload" : "cloudOff"}
            size={15}
            tone={online ? "primary" : "muted"}
          />
          <Text variant="caption" tone={online ? "primary" : "muted"}>
            {label}
          </Text>
        </View>
      ) : null}
      <SafeAreaInsetsContext.Provider value={show ? below : insets}>
        {children}
      </SafeAreaInsetsContext.Provider>
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  strip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Space[2],
    paddingBottom: Space[1] + 2,
    paddingHorizontal: Space[4],
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
})
