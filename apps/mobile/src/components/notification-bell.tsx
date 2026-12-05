import { router } from "expo-router"
import { Pressable, StyleSheet, View } from "react-native"

import { Icon, Text } from "@/components/ui"
import { TOUCH } from "@/constants/theme"
import { useUnreadCount } from "@/features/inbox"
import { useTheme } from "@/hooks/use-theme"

/** Home's bell: opens your notifications, with the unread count. */
export function NotificationBell() {
  const t = useTheme()
  const unread = useUnreadCount().data?.unread ?? 0
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        unread ? `Notifications, ${unread} unread` : "Notifications"
      }
      onPress={() => router.push("/notifications")}
      hitSlop={6}
      style={({ pressed }) => [
        styles.bell,
        { backgroundColor: pressed ? t.pressed : "transparent" },
      ]}
    >
      <Icon name="bell" size={24} />
      {unread ? (
        <View
          style={[
            styles.badge,
            { backgroundColor: t.primary, borderColor: t.canvas },
          ]}
        >
          <Text
            variant="caption"
            style={[styles.count, { color: t.onPrimary }]}
            maxFontSizeMultiplier={1.2}
          >
            {unread > 99 ? "99+" : unread}
          </Text>
        </View>
      ) : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  bell: {
    width: TOUCH - 4,
    height: TOUCH - 4,
    borderRadius: (TOUCH - 4) / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: 4,
    right: 2,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  count: { fontSize: 11, lineHeight: 13 },
})
