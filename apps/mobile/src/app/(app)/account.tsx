import { useQueryClient } from "@tanstack/react-query"
import { PLANS } from "@workspace/contracts"
import { router, Stack } from "expo-router"
import * as WebBrowser from "expo-web-browser"
import * as React from "react"
import { Platform, ScrollView, Share, StyleSheet, View } from "react-native"

import { useMiniPlayerInset } from "@/components/nav/mini-player"
import { EmailSettings } from "@/components/email-settings"
import { NotificationSettings } from "@/components/notification-settings"
import {
  Avatar,
  Chip,
  confirm,
  Icon,
  IconTile,
  ListGroup,
  ListItem,
  SectionHeader,
  SegmentedControl,
  SwitchRow,
  Text,
  toast,
} from "@/components/ui"
import { Space } from "@/constants/theme"
import { useMe } from "@/features/me"
import { usePortfolio } from "@/features/portfolio"
import { canTrackTime } from "@/features/time"
import { useTheme } from "@/hooks/use-theme"
import { errorMessage } from "@/lib/api"
import { authClient } from "@/lib/auth-client"
import { MAX_CONTENT_WIDTH } from "@/lib/breakpoint"
import { WEB_URL } from "@/lib/config"
import { initials } from "@/lib/format"
import {
  sinceLabel,
  useFailedCount,
  useLastSynced,
  useQueuedCount,
} from "@/lib/offline"
import { portfolioRow } from "@/lib/portfolio"
import { REMINDER_HOURS } from "@/lib/reminder-schedule"
import { available as runningNotificationAvailable } from "@/lib/running-timer-notification"
import { signOut } from "@/lib/session"
import { type Appearance, useAppearanceStore } from "@/stores/appearance-store"
import { useReminderSettings } from "@/stores/reminder-settings"
import { useWorkspaceStore } from "@/stores/workspace-store"

/**
 * You and this phone: who's signed in, the workspace you're in, how the
 * app looks, notifications, the timer reminder, and signing out. Profile,
 * password and two-factor settings are on the web.
 */
export default function AccountScreen() {
  const t = useTheme()
  const playerInset = useMiniPlayerInset()
  const session = authClient.useSession()
  const me = useMe()
  const workspace = useWorkspaceStore((s) => s.workspace)
  const [signingOut, setSigningOut] = React.useState(false)
  const user = session.data?.user
  const plan = me.data ? PLANS[me.data.plan.key]?.name : undefined

  const askSignOut = async () => {
    const ok = await confirm({
      title: "Sign out?",
      message:
        "This phone forgets your session and its timer reminder, and stops getting notifications. Your data stays in Billleaf.",
      confirmLabel: "Sign out",
      destructive: true,
    })
    if (!ok) return
    setSigningOut(true)
    await signOut()
  }

  const openWeb = () => {
    const url = workspace ? `${WEB_URL}/${workspace.slug}/account` : WEB_URL
    void WebBrowser.openBrowserAsync(url).catch((e) =>
      toast.error(errorMessage(e))
    )
  }

  return (
    <View style={[styles.flex, { backgroundColor: t.canvas }]}>
      <Stack.Screen options={{ title: "Account" }} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Space[8] + playerInset },
        ]}
      >
        <View style={styles.who} accessible>
          <Avatar
            label={initials(user?.name, user?.email)}
            size={56}
            round
            tone="solid"
          />
          <View style={styles.flex}>
            <Text variant="headline" numberOfLines={1}>
              {user?.name ?? "…"}
            </Text>
            <Text variant="callout" tone="muted" numberOfLines={1}>
              {user?.email}
            </Text>
          </View>
        </View>

        <View>
          <SectionHeader title="Workspace" />
          <ListGroup>
            <ListItem
              title={workspace?.name ?? "…"}
              subtitle={plan ? `${plan} plan` : undefined}
              leading={<IconTile icon="building" tone="primary" />}
              trailing={
                <Text variant="label" tone="primary" style={styles.bold}>
                  Switch
                </Text>
              }
              accessibilityLabel={`${workspace?.name}${plan ? `, ${plan} plan` : ""}. Switch workspace`}
              onPress={() => router.push("/workspaces")}
            />
          </ListGroup>
        </View>

        <PortfolioSection
          canRead={Boolean(me.data?.permissions.includes("portfolio.read"))}
        />

        <AppearanceSetting />

        <NotificationSettings />

        <EmailSettings />

        {canTrackTime(me.data) ? <ReminderSetting /> : null}

        <View>
          <SectionHeader title="Account" />
          <ListGroup>
            <SyncRow />
            <ListItem
              title="Profile and security"
              subtitle="Name, password, two-factor and sessions, on the web"
              subtitleLines={2}
              leading={<IconTile icon="lock" />}
              trailing={<Icon name="external" size={18} tone="muted" />}
              accessibilityHint="Opens Billleaf in your browser"
              onPress={openWeb}
            />
            <ListItem
              title={signingOut ? "Signing out…" : "Sign out"}
              leading={<IconTile icon="logout" tone="out" />}
              onPress={signingOut ? undefined : () => void askSignOut()}
            />
            <ListItem
              title="Delete account"
              subtitle="Remove your account and its data"
              leading={<IconTile icon="trash" tone="out" />}
              chevron
              onPress={() => router.push("/account-delete")}
            />
          </ListGroup>
        </View>
      </ScrollView>
    </View>
  )
}

/**
 * When the app last heard from Billleaf, and what's waiting or refused
 * from offline use (opens Offline changes).
 */
function SyncRow() {
  const qc = useQueryClient()
  const last = useLastSynced(qc)
  const waiting = useQueuedCount()
  const failed = useFailedCount()
  const status = failed
    ? `${failed} couldn't sync`
    : waiting
      ? `${waiting} waiting to sync`
      : "Everything's synced"
  return (
    <ListItem
      title="Offline changes"
      subtitle={`${status} · last synced ${last ? sinceLabel(last) : "not yet"}`}
      subtitleLines={2}
      leading={
        <IconTile
          icon={failed ? "alert" : waiting ? "cloudUpload" : "cloudDone"}
          tone={failed || waiting ? "out" : "neutral"}
        />
      }
      chevron
      onPress={() => router.push("/sync")}
    />
  )
}

/**
 * The workspace's public page: share or open it once it's published, or a
 * pointer to set it up on the web. Hidden without access, or before it loads.
 */
function PortfolioSection({ canRead }: { canRead: boolean }) {
  const portfolio = usePortfolio(canRead)
  const slug = useWorkspaceStore((s) => s.workspace?.slug)
  const row = canRead ? portfolioRow(portfolio.data, WEB_URL) : null
  if (!row) return null

  const open = (url: string) =>
    void WebBrowser.openBrowserAsync(url).catch((e) =>
      toast.error(errorMessage(e))
    )
  const share = (url: string) =>
    void Share.share(
      Platform.OS === "ios" ? { url } : { message: url, title: "My page" }
    ).catch((e) => toast.error(errorMessage(e)))

  return (
    <View>
      <SectionHeader title="Portfolio" />
      <ListGroup>
        {row.kind === "published" ? (
          <>
            <ListItem
              title="Share your page"
              subtitle={row.subtitle}
              subtitleLines={2}
              leading={<IconTile icon="share" tone="primary" />}
              accessibilityHint="Opens the share sheet with your page's link"
              onPress={() => share(row.url)}
            />
            <ListItem
              title="Open your page"
              leading={<IconTile icon="eye" />}
              trailing={<Icon name="external" size={18} tone="muted" />}
              accessibilityHint="Opens your public page in your browser"
              onPress={() => open(row.url)}
            />
            {row.recap ? (
              <ListItem
                title={`Your ${row.recap.year} recap`}
                subtitle={row.recap.subtitle}
                leading={<IconTile icon="star" tone="primary" />}
                accessibilityHint="Opens your year on Billleaf as an image you can share"
                onPress={() => share(row.recap!.url)}
              />
            ) : null}
          </>
        ) : (
          <ListItem
            title="Your portfolio"
            subtitle={row.subtitle}
            subtitleLines={2}
            leading={<IconTile icon="star" />}
            trailing={<Icon name="external" size={18} tone="muted" />}
            accessibilityHint="Opens portfolio settings in your browser"
            onPress={() =>
              open(
                slug
                  ? `${WEB_URL}/${slug}/settings/portfolio`
                  : `${WEB_URL}/app`
              )
            }
          />
        )}
      </ListGroup>
    </View>
  )
}

/** Light, dark or follow the phone. */
function AppearanceSetting() {
  const appearance = useAppearanceStore((s) => s.appearance)
  const setAppearance = useAppearanceStore((s) => s.setAppearance)
  return (
    <View style={styles.group}>
      <SectionHeader title="Appearance" />
      <SegmentedControl<Appearance>
        options={[
          { value: "system", label: "System" },
          { value: "light", label: "Light" },
          { value: "dark", label: "Dark" },
        ]}
        value={appearance}
        onChange={(a) => {
          setAppearance(a)
          toast.success(
            a === "system"
              ? "Following your phone's theme"
              : `${a === "light" ? "Light" : "Dark"} theme on`
          )
        }}
      />
      <ListGroup>
        <ListItem
          title="Home layout"
          subtitle="Order and hide its sections"
          leading={<IconTile icon="home" size={32} />}
          chevron
          onPress={() => router.push("/home-layout")}
        />
      </ListGroup>
    </View>
  )
}

/**
 * The running timer in the notification shade (Android), and after how
 * long a running timer gets a "still running?" notification.
 */
function ReminderSetting() {
  const { hours, setHours, showRunning, setShowRunning } = useReminderSettings()
  const options = [
    { label: "Off", value: null },
    ...REMINDER_HOURS.map((h) => ({ label: `${h} h`, value: h })),
  ]
  return (
    <View style={styles.group}>
      <SectionHeader title="Timer" />
      {runningNotificationAvailable ? (
        <ListGroup>
          <SwitchRow
            title="Show the running timer"
            subtitle={
              Platform.OS === "ios"
                ? "On the Lock Screen and in the Dynamic Island, with Stop"
                : "In your notifications, with a Stop button"
            }
            value={showRunning}
            onValueChange={setShowRunning}
          />
        </ListGroup>
      ) : null}
      <Text variant="label" tone="muted" style={styles.subhead}>
        Reminder
      </Text>
      <View style={styles.chips}>
        {options.map((o) => (
          <Chip
            key={o.label}
            label={o.label}
            selected={hours === o.value}
            onPress={() => setHours(o.value)}
          />
        ))}
      </View>
      <Text variant="caption" tone="muted">
        {hours
          ? `A notification asks whether your timer is still running once it has run for ${hours} hours. On this phone only.`
          : "No reminder for a timer left running. On this phone only."}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    padding: Space[4],
    gap: Space[5],
    width: "100%",
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: "center",
  },
  who: { flexDirection: "row", alignItems: "center", gap: Space[3] },
  group: { gap: Space[2] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: Space[2] },
  subhead: { marginTop: Space[2] },
  bold: { fontWeight: "600" },
})
