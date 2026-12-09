import { router } from "expo-router"
import * as React from "react"
import { Pressable, ScrollView, StyleSheet, View } from "react-native"

import {
  AttentionCard,
  BooksCard,
  OwedCard,
  ReceivedCard,
  TimeCard,
} from "@/components/home/cards"
import { NoticeBanner } from "@/components/notice-banner"
import { NotificationBell } from "@/components/notification-bell"
import { TimeZonePrompt } from "@/components/time-zone-prompt"
import { statusKey } from "@/features/status"
import { HoldToArrange } from "@/components/home/arrange-home"
import { HomeEditor } from "@/components/home/home-editor"
import { QuickActions } from "@/components/home/quick-actions"
import { TimeWalletCard, WalletCard } from "@/components/home/wallet-card"
import { useMiniPlayerInset } from "@/components/nav/mini-player"
import {
  AppBar,
  Avatar,
  Button,
  EmptyState,
  ErrorState,
  RefreshControl,
  SkeletonRows,
} from "@/components/ui"
import { Space } from "@/constants/theme"
import { useDashboard, useMyTimeSummary } from "@/features/dashboard"
import { useMe } from "@/features/me"
import { useWorkspaceProfile } from "@/features/workspaces"
import { useTheme } from "@/hooks/use-theme"
import { authClient } from "@/lib/auth-client"
import { MAX_CONTENT_WIDTH } from "@/lib/breakpoint"
import { nowIn } from "@/lib/cashbook"
import { initials } from "@/lib/format"
import { periodRange } from "@/lib/home"
import { type HomeSectionKey, homeSections } from "@/lib/home-sections"
import { canTrackTime, moneyPanes } from "@/lib/nav"
import { queryClient } from "@/lib/query-client"
import { useHomeStore } from "@/stores/home-store"
import { useWorkspaceStore } from "@/stores/workspace-store"

/** By the phone's own clock: it's where you are, not the workspace. */
function greeting() {
  const h = new Date().getHours()
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"
}

/**
 * Home: your money at a glance (wallet card), one-tap actions, what needs
 * you, your time, what you're owed and received, and your books, in the
 * order you set (kept on the phone): hold any section to arrange Home in
 * place, or use Edit Home. Only the cards your
 * role and plan can use show.
 */
export default function HomeScreen() {
  const t = useTheme()
  const playerInset = useMiniPlayerInset()
  const session = authClient.useSession()
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  const me = useMe()
  const profile = useWorkspaceProfile()
  const locale =
    profile.data?.locale ?? Intl.DateTimeFormat().resolvedOptions().locale
  const dashboard = useDashboard()
  const d = dashboard.data
  const today = d?.today
  const now = nowIn(profile.data?.timezone)
  const has = (p: string) =>
    (me.data?.permissions as string[] | undefined)?.includes(p) ?? false
  const cashbook = moneyPanes(me.data?.permissions).includes("cashbook")
  const canTrack = canTrackTime(me.data)
  // A role without cashbooks sees its week where the wallet card would be.
  const week = useMyTimeSummary(
    today ? periodRange("week", today) : undefined,
    canTrack && !cashbook
  )
  const savedSections = useHomeStore((s) => s.sections)
  const sections = homeSections(me.data, savedSections)
    .filter((s) => s.visible)
    .map((s) => s.key)
  const setSections = useHomeStore((s) => s.setSections)
  const [arranging, setArranging] = React.useState(false)
  const [refreshing, setRefreshing] = React.useState(false)

  const refresh = async () => {
    setRefreshing(true)
    await Promise.all([
      me.refetch(),
      dashboard.refetch(),
      queryClient.invalidateQueries({ queryKey: ["cashbooks", ws] }),
      queryClient.invalidateQueries({ queryKey: ["time", ws] }),
      queryClient.invalidateQueries({ queryKey: ["approvals", ws] }),
      queryClient.invalidateQueries({ queryKey: statusKey }),
    ])
    setRefreshing(false)
  }

  const user = session.data?.user
  const firstName = user?.name?.split(" ")[0]
  const dateLine = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${today ?? now.date}T00:00:00Z`))
  const nothing =
    d && me.data && !cashbook && !canTrack && !d.receivables && !d.received

  /** One Home section, as it shows on Home and in the editor. */
  const renderSection = (key: HomeSectionKey): React.ReactNode => {
    switch (key) {
      case "wallet":
        return cashbook ? (
          <WalletCard locale={locale} today={today} />
        ) : canTrack ? (
          <TimeWalletCard
            total={week.data?.totalSeconds}
            billable={week.data?.billableSeconds}
            todaySeconds={
              week.data
                ? (week.data.byDay.find((x) => x.date === today)?.seconds ?? 0)
                : undefined
            }
          />
        ) : null
      case "quickActions":
        return <QuickActions />
      case "attention":
        return (
          <AttentionCard
            dashboard={d}
            locale={locale}
            today={today}
            canApprove={has("time.approve")}
            canTrack={canTrack}
          />
        )
      case "time":
        return <TimeCard today={today} locale={locale} />
      case "owed":
        return d?.receivables ? (
          <OwedCard dashboard={d} locale={locale} />
        ) : null
      case "received":
        return d?.received ? (
          <ReceivedCard dashboard={d} locale={locale} />
        ) : null
      case "books":
        return <BooksCard locale={locale} />
    }
  }

  if (arranging && me.data)
    return (
      <View style={[styles.flex, { backgroundColor: t.canvas }]}>
        <AppBar title="Edit Home" subtitle="Drag to arrange your sections" />
        <HomeEditor
          initial={homeSections(me.data, savedSections)}
          render={renderSection}
          onDone={(rows) => {
            setSections(rows)
            setArranging(false)
          }}
        />
      </View>
    )

  return (
    <View style={[styles.flex, { backgroundColor: t.canvas }]}>
      <AppBar
        title={firstName ? `${greeting()}, ${firstName}` : greeting()}
        subtitle={dateLine}
        trailing={
          <View style={styles.trailing}>
            <NotificationBell />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Account"
              accessibilityHint="Appearance, notifications, the timer reminder and signing out"
              onPress={() => router.push("/account")}
              hitSlop={6}
            >
              <Avatar
                label={initials(user?.name, user?.email)}
                size={40}
                round
                tone="solid"
              />
            </Pressable>
          </View>
        }
      />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Space[8] + playerInset },
        ]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} />
        }
      >
        <NoticeBanner />
        <TimeZonePrompt />

        {dashboard.error && !d ? (
          <ErrorState
            error={dashboard.error}
            onRetry={() => void dashboard.refetch()}
          />
        ) : !d && dashboard.fetchStatus === "paused" ? (
          <EmptyState
            icon="offline"
            title="You're offline"
            body="Home fills in as soon as you're back online."
          />
        ) : null}

        <HoldToArrange onHold={() => me.data && setArranging(true)}>
          <View style={styles.sections}>
            {sections.map((key) => (
              <React.Fragment key={key}>{renderSection(key)}</React.Fragment>
            ))}
          </View>
        </HoldToArrange>

        {!d && !dashboard.error ? <SkeletonRows rows={3} /> : null}

        {nothing ? (
          <EmptyState
            icon="home"
            title="Nothing here for your role yet"
            body="Open Billleaf on the web for everything else."
          />
        ) : null}

        {me.data && !arranging ? (
          <View style={styles.edit}>
            <Button
              title="Edit Home"
              icon="edit"
              variant="ghost"
              onPress={() => setArranging(true)}
            />
          </View>
        ) : null}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  edit: { alignItems: "center" },
  trailing: { flexDirection: "row", alignItems: "center", gap: Space[1] },
  sections: { gap: Space[5] },
  content: {
    paddingHorizontal: Space[4],
    paddingTop: Space[2],
    gap: Space[5],
    width: "100%",
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: "center",
  },
})
