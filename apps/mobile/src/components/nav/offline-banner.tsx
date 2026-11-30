import { onlineManager } from "@tanstack/react-query"
import { router } from "expo-router"
import * as React from "react"
import { Pressable, StyleSheet, View } from "react-native"
import {
  SafeAreaInsetsContext,
  useSafeAreaInsets,
} from "react-native-safe-area-context"

import { Icon, Text } from "@/components/ui"
import { Space } from "@/constants/theme"
import { useTheme } from "@/hooks/use-theme"
import { useFailedCount, useQueuedCount } from "@/lib/offline"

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
  const failed = useFailedCount()
  const show = !online || waiting > 0 || failed > 0
  // Changes, not entries: a timer started and stopped offline is two.
  const count = (n: number) => `${n} ${n === 1 ? "change" : "changes"}`
  const label = failed
    ? `${count(failed)} couldn't sync · Review`
    : online
      ? `Syncing ${count(waiting)}…`
      : waiting
        ? `Offline · ${count(waiting)} waiting to sync`
        : "Offline · showing what was last loaded"
  const tone = failed ? "warning" : online ? "primary" : "muted"
  const below = React.useMemo(() => ({ ...insets, top: 0 }), [insets])
  // With changes to look at: opens Offline changes.
  const open =
    waiting > 0 || failed > 0 ? () => router.push("/sync") : undefined

  return (
    <View style={styles.flex}>
      {show ? (
        <Pressable
          onPress={open}
          disabled={!open}
          accessibilityRole={open ? "button" : "alert"}
          accessibilityLiveRegion="polite"
          accessibilityHint={open ? "Opens Offline changes" : undefined}
          style={[
            styles.strip,
            {
              paddingTop: insets.top + Space[1],
              backgroundColor: failed
                ? t.warningSoft
                : online
                  ? t.primarySoft
                  : t.surfaceMuted,
              borderBottomColor: t.border,
            },
          ]}
        >
          <Icon
            name={failed ? "alert" : online ? "cloudUpload" : "cloudOff"}
            size={15}
            tone={tone}
          />
          <Text variant="caption" tone={tone}>
            {label}
          </Text>
          {open ? <Icon name="chevronRight" size={14} tone={tone} /> : null}
        </Pressable>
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
