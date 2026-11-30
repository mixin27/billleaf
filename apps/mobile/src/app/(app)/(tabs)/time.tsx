import {
  addDays,
  formatDuration,
  type TimeEntry,
  weekStart as weekStartOf,
} from "@workspace/contracts"
import { router, useLocalSearchParams } from "expo-router"
import * as React from "react"
import { Pressable, ScrollView, StyleSheet, View } from "react-native"

import { useMiniPlayerInset } from "@/components/nav/mini-player"
import {
  TimeEntryRow,
  WeekStatusCard,
  WeekStrip,
} from "@/components/time/time-parts"
import {
  AppBar,
  EmptyState,
  ErrorState,
  Fab,
  IconTile,
  ListGroup,
  ListItem,
  RefreshControl,
  SectionHeader,
  SegmentedControl,
  SkeletonRows,
  Text,
} from "@/components/ui"
import { Space } from "@/constants/theme"
import { useTimesheetApprovals } from "@/features/approvals"
import { useDashboard } from "@/features/dashboard"
import { useMe } from "@/features/me"
import { useTimeEntries } from "@/features/time"
import { useWorkspaceProfile } from "@/features/workspaces"
import { useBreakpoint } from "@/hooks/use-breakpoint"
import { useTheme } from "@/hooks/use-theme"
import { MAX_CONTENT_WIDTH } from "@/lib/breakpoint"
import { dayHeading } from "@/lib/cashbook"
import { queryClient } from "@/lib/query-client"
import { useReminderSettings } from "@/stores/reminder-settings"

type View_ = "day" | "week"

/** Width of the week picker beside the entries (wide tablets). */
const PICKER_WIDTH = 380

/**
 * Your time: a week strip to pick a day, that day's entries (or the whole
 * week with where it stands for approval), and Log time. The timer itself
 * is the dock in the middle of the bar. On a wide tablet the week picker
 * sits on the left and what was tracked on the right.
 */
export default function TimeScreen() {
  const t = useTheme()
  const bp = useBreakpoint()
  const playerInset = useMiniPlayerInset()
  const dashboard = useDashboard()
  const today = dashboard.data?.today
  const locale =
    useWorkspaceProfile().data?.locale ??
    Intl.DateTimeFormat().resolvedOptions().locale
  const [picked, setPicked] = React.useState<string | null>(null)
  const [view, setView] = React.useState<View_>("day")
  const day = picked ?? today
  const ws = day ? weekStartOf(day) : undefined

  // A "your week was reviewed" push (or Home) opens on that week (?week=).
  const { week: weekParam } = useLocalSearchParams<{ week?: string }>()
  React.useEffect(() => {
    if (!weekParam || !/^\d{4}-\d{2}-\d{2}$/.test(weekParam) || !today) return
    setPicked(weekParam >= weekStartOf(today) ? null : weekParam)
    setView("week")
    router.setParams({ week: undefined })
  }, [weekParam, today])

  const entries = useTimeEntries(
    { from: ws ?? "", to: ws ? addDays(ws, 6) : "", memberId: "me" },
    Boolean(ws)
  )
  const items = entries.data?.items
  const { totals, byDay } = React.useMemo(() => {
    const totals = new Map<string, number>()
    const byDay = new Map<string, TimeEntry[]>()
    for (const e of items ?? []) {
      totals.set(
        e.entryDate,
        (totals.get(e.entryDate) ?? 0) + (e.durationSeconds ?? 0)
      )
      byDay.set(e.entryDate, [...(byDay.get(e.entryDate) ?? []), e])
    }
    return { totals, byDay }
  }, [items])
  const weekTotal = entries.data?.totalSeconds ?? 0
  const [refreshing, setRefreshing] = React.useState(false)

  const refresh = async () => {
    setRefreshing(true)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["time"] }),
      dashboard.refetch(),
    ])
    setRefreshing(false)
  }

  const select = (d: string) => {
    if (!today) return
    setPicked(d >= today ? null : d)
  }

  const dayEntries = day ? (byDay.get(day) ?? []) : []
  const days = ws
    ? Array.from({ length: 7 }, (_, i) => addDays(ws, 6 - i)).filter((d) =>
        byDay.has(d)
      )
    : []

  const split = bp === "expanded"
  const loading = !entries.data || !day || !today
  const failed = entries.error && !entries.data
  const bottom = { paddingBottom: Space[16] + Space[4] + playerInset }
  const refreshControl = (
    <RefreshControl refreshing={refreshing} onRefresh={refresh} />
  )

  // Where you are: approvals, Day or Week, and the week to pick a day from.
  const picker = (
    <>
      <ApprovalsRow />
      <SegmentedControl
        options={[
          { value: "day", label: "Day" },
          { value: "week", label: "Week" },
        ]}
        value={view}
        onChange={setView}
      />
      {day && today && ws ? (
        <WeekStrip
          weekStart={ws}
          selected={day}
          today={today}
          totals={totals}
          locale={locale}
          onSelect={select}
        />
      ) : (
        <SkeletonRows rows={1} />
      )}
    </>
  )
  const weekStatus =
    view === "week" && !loading && !failed ? (
      <WeekStatusCard
        day={day}
        today={today}
        locale={locale}
        total={weekTotal}
      />
    ) : null

  // What was tracked: the picked day, or the whole week day by day.
  const tracked = failed ? (
    <ErrorState
      compact
      error={entries.error}
      onRetry={() => void entries.refetch()}
    />
  ) : loading ? (
    <SkeletonRows rows={4} />
  ) : view === "day" ? (
    <View>
      <SectionHeader
        title={dayHeading(day, locale, today)}
        trailing={
          <Text variant="label" tone="muted" numeric>
            {formatDuration(totals.get(day) ?? 0)}
          </Text>
        }
      />
      {dayEntries.length === 0 ? (
        <EmptyState
          icon="clock"
          title={
            day === today
              ? "Nothing tracked yet today"
              : "Nothing tracked on this day"
          }
          body="Start the timer from the button in the middle of the bar, or log time you forgot."
          action={{
            label: "Log time",
            icon: "plus",
            onPress: () =>
              router.push({ pathname: "/entry-edit", params: { date: day } }),
          }}
        />
      ) : (
        <ListGroup>
          {dayEntries.map((e) => (
            <TimeEntryRow key={e.id} entry={e} />
          ))}
        </ListGroup>
      )}
    </View>
  ) : days.length === 0 ? (
    <EmptyState
      icon="clock"
      title="Nothing tracked this week"
      body="Time you track or log shows here, day by day."
    />
  ) : (
    days.map((d) => (
      <View key={d}>
        <SectionHeader
          title={dayHeading(d, locale, today)}
          trailing={
            <Text variant="label" tone="muted" numeric>
              {formatDuration(totals.get(d) ?? 0)}
            </Text>
          }
        />
        <ListGroup>
          {(byDay.get(d) ?? []).map((e) => (
            <TimeEntryRow key={e.id} entry={e} />
          ))}
        </ListGroup>
      </View>
    ))
  )

  const fab = day ? (
    <Fab
      label="Log time"
      onPress={() =>
        router.push({ pathname: "/entry-edit", params: { date: day } })
      }
      bottom={Space[4] + playerInset}
    />
  ) : null

  return (
    <View style={[styles.flex, { backgroundColor: t.canvas }]}>
      <AppBar title="Time" fullWidth={split} />
      {split ? (
        <View style={styles.split}>
          <ScrollView
            style={[styles.pickerPane, { borderRightColor: t.border }]}
            contentContainerStyle={[styles.content, bottom]}
            refreshControl={refreshControl}
          >
            {picker}
            {weekStatus}
            <ReminderLink />
          </ScrollView>
          <View style={styles.flex}>
            <ScrollView
              contentContainerStyle={[styles.content, styles.centred, bottom]}
              refreshControl={refreshControl}
            >
              {tracked}
            </ScrollView>
            {fab}
          </View>
        </View>
      ) : (
        <>
          <ScrollView
            contentContainerStyle={[styles.content, styles.centred, bottom]}
            refreshControl={refreshControl}
          >
            {picker}
            {weekStatus}
            {tracked}
            <ReminderLink />
          </ScrollView>
          {fab}
        </>
      )}
    </View>
  )
}

/** Approvers, with approvals on: how many weeks are waiting. */
function ApprovalsRow() {
  const canApprove = useMe().data?.permissions.includes("time.approve") ?? false
  const list = useTimesheetApprovals("submitted", canApprove)
  if (!canApprove || !list.data?.enabled) return null
  const n = list.data.pendingCount
  return (
    <ListGroup>
      <ListItem
        title="Timesheet approvals"
        subtitle={
          n === 0
            ? "Nothing waiting"
            : `${n} ${n === 1 ? "week" : "weeks"} waiting for you`
        }
        leading={<IconTile icon="checklist" tone={n ? "primary" : "neutral"} />}
        chevron
        onPress={() => router.push("/approvals")}
      />
    </ListGroup>
  )
}

/** Where the timer reminder is set (Account), with what it's set to. */
function ReminderLink() {
  const hours = useReminderSettings((s) => s.hours)
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityHint="Opens Account, where the timer reminder is set"
      onPress={() => router.push("/account")}
      hitSlop={8}
    >
      <Text variant="caption" tone="muted" style={styles.center}>
        {hours
          ? `Timer reminder after ${hours} hours of running. `
          : "Timer reminder off. "}
        <Text variant="caption" tone="primary" style={{ fontWeight: "600" }}>
          Change
        </Text>
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: Space[4], paddingTop: Space[2], gap: Space[4] },
  centred: { width: "100%", maxWidth: MAX_CONTENT_WIDTH, alignSelf: "center" },
  split: { flex: 1, flexDirection: "row" },
  // Same width as Money's books list beside an open book.
  pickerPane: { width: PICKER_WIDTH, flexGrow: 0, borderRightWidth: 1 },
  center: { textAlign: "center" },
})
