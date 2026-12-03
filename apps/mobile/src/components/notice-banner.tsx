import type { NoticeKind, PublicNotice } from "@workspace/contracts"
import * as WebBrowser from "expo-web-browser"
import { Pressable, StyleSheet, View } from "react-native"

import { Icon, type IconName, Text } from "@/components/ui"
import { Radius, Space } from "@/constants/theme"
import { usePublicStatus } from "@/features/status"
import { useTheme } from "@/hooks/use-theme"
import { useNoticesStore } from "@/stores/notices-store"

const KIND: Record<
  NoticeKind,
  {
    icon: IconName
    tone: "out" | "warning" | "info"
    bg: "outSoft" | "warningSoft" | "infoSoft"
  }
> = {
  incident: { icon: "alert", tone: "out", bg: "outSoft" },
  maintenance: { icon: "settings", tone: "warning", bg: "warningSoft" },
  info: { icon: "info", tone: "info", bg: "infoSoft" },
}

const dayTime = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
})
const time = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
})

function windowLabel(n: PublicNotice) {
  if (n.kind !== "maintenance" || !n.startsAt) return null
  const start = new Date(n.startsAt)
  if (!n.endsAt) return `From ${dayTime.format(start)}`
  const end = new Date(n.endsAt)
  return `${dayTime.format(start)} – ${
    start.toDateString() === end.toDateString()
      ? time.format(end)
      : dayTime.format(end)
  }`
}

/**
 * Billleaf-wide notices (maintenance, incidents, news) at the top of Home.
 * Dismissed ones stay hidden on this phone; incidents can't be dismissed.
 */
export function NoticeBanner() {
  const status = usePublicStatus()
  const dismissed = useNoticesStore((s) => s.dismissed)
  const dismiss = useNoticesStore((s) => s.dismiss)
  const all = status.data?.notices ?? []
  const notices = all.filter((n) => !n.dismissible || !dismissed.includes(n.id))
  if (!notices.length) return null
  const live = all.map((n) => n.id)
  return (
    <View style={styles.list}>
      {notices.map((n) => (
        <NoticeCard
          key={n.id}
          notice={n}
          onDismiss={() => dismiss(n.id, live)}
        />
      ))}
    </View>
  )
}

function NoticeCard({
  notice: n,
  onDismiss,
}: {
  notice: PublicNotice
  onDismiss: () => void
}) {
  const t = useTheme()
  const k = KIND[n.kind]
  const when = windowLabel(n)
  return (
    <View
      accessibilityRole={n.kind === "incident" ? "alert" : "summary"}
      style={[styles.card, { backgroundColor: t[k.bg], borderColor: t.border }]}
    >
      <Icon name={k.icon} size={18} tone={k.tone} />
      <View style={styles.text}>
        <Text variant="bodyStrong">{n.title}</Text>
        {when ? (
          <Text variant="caption" tone="muted">
            {when}
          </Text>
        ) : null}
        {n.body ? (
          <Text variant="callout" tone="muted">
            {n.body}
          </Text>
        ) : null}
        {n.linkUrl ? (
          <Pressable
            accessibilityRole="link"
            hitSlop={8}
            onPress={() =>
              void WebBrowser.openBrowserAsync(n.linkUrl!).catch(
                () => undefined
              )
            }
          >
            <Text variant="label" tone="primary">
              Details
            </Text>
          </Pressable>
        ) : null}
      </View>
      {n.dismissible ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Dismiss ${n.title}`}
          hitSlop={10}
          onPress={onDismiss}
        >
          <Icon name="close" size={18} tone="muted" />
        </Pressable>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  list: { gap: Space[2] },
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Space[3],
    padding: Space[3],
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  text: { flex: 1, gap: Space[1] },
})
