import { Stack } from "expo-router"
import * as React from "react"
import { FlatList, StyleSheet, View } from "react-native"

import { useMiniPlayerInset } from "@/components/nav/mini-player"
import {
  Button,
  EmptyState,
  ErrorState,
  IconTile,
  type IconName,
  ListItem,
  RefreshControl,
  SkeletonRows,
  Text,
} from "@/components/ui"
import { Space } from "@/constants/theme"
import {
  useInbox,
  useMarkAllRead,
  useOpenNotification,
  useUnreadCount,
} from "@/features/inbox"
import { useTheme } from "@/hooks/use-theme"
import { MAX_CONTENT_WIDTH } from "@/lib/breakpoint"
import { ago } from "@/lib/inbox"

const ICONS: Record<string, IconName> = {
  "quote.answered": "quote",
  "contract.signed": "contract",
  "payment.received": "payment",
  "timesheet.submitted": "checklist",
  "timesheet.reviewed": "clock",
  "portfolio.inquiry": "briefcase",
  "portfolio.testimonial": "star",
}

/**
 * Your notifications from every workspace, newest first: what your phone
 * was pushed, and what it missed. Tapping one opens it, like its push.
 */
export default function NotificationsScreen() {
  const t = useTheme()
  const playerInset = useMiniPlayerInset()
  const inbox = useInbox()
  const unread = useUnreadCount().data?.unread ?? 0
  const markAll = useMarkAllRead()
  const open = useOpenNotification()
  const [refreshing, setRefreshing] = React.useState(false)
  const items = inbox.data?.pages.flatMap((p) => p.items) ?? []

  return (
    <View style={[styles.flex, { backgroundColor: t.canvas }]}>
      <Stack.Screen
        options={{
          title: "Notifications",
          headerRight: () =>
            unread ? (
              <Button
                title="Mark all read"
                variant="ghost"
                size="sm"
                fullWidth={false}
                loading={markAll.isPending}
                onPress={() => markAll.mutate()}
              />
            ) : null,
        }}
      />
      {inbox.error && !inbox.data ? (
        <View style={styles.content}>
          <ErrorState
            error={inbox.error}
            onRetry={() => void inbox.refetch()}
          />
        </View>
      ) : !inbox.data ? (
        <View style={styles.content}>
          <SkeletonRows rows={5} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(n) => n.id}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Space[8] + playerInset },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true)
                await inbox.refetch()
                setRefreshing(false)
              }}
            />
          }
          onEndReached={() => {
            if (inbox.hasNextPage && !inbox.isFetchingNextPage)
              void inbox.fetchNextPage()
          }}
          onEndReachedThreshold={0.5}
          ListEmptyComponent={
            <EmptyState
              icon="bell"
              title="No notifications yet"
              body="Accepted quotes, signed contracts, payments and timesheets show up here, even when your phone missed the push."
            />
          }
          ListFooterComponent={
            inbox.isFetchingNextPage ? <SkeletonRows rows={2} /> : undefined
          }
          renderItem={({ item: n }) => {
            const isUnread = !n.readAt
            const where = n.workspace?.name ?? "Billleaf"
            return (
              <View
                style={[
                  styles.row,
                  {
                    backgroundColor: isUnread ? t.surface : "transparent",
                    borderColor: t.border,
                  },
                ]}
              >
                <ListItem
                  title={
                    <Text
                      variant={isUnread ? "bodyStrong" : "body"}
                      numberOfLines={2}
                    >
                      {n.title}
                    </Text>
                  }
                  subtitle={
                    <View>
                      {n.body ? (
                        <Text variant="callout" tone="muted" numberOfLines={2}>
                          {n.body}
                        </Text>
                      ) : null}
                      <Text variant="caption" tone="muted">
                        {where} · {ago(n.createdAt)}
                      </Text>
                    </View>
                  }
                  leading={
                    <IconTile
                      icon={ICONS[n.type] ?? "bell"}
                      tone={isUnread ? "primary" : "neutral"}
                    />
                  }
                  trailing={
                    isUnread ? (
                      <View
                        style={[styles.dot, { backgroundColor: t.primary }]}
                      />
                    ) : null
                  }
                  accessibilityLabel={`${isUnread ? "Unread. " : ""}${n.title}. ${n.body} ${where}, ${ago(n.createdAt)}`}
                  onPress={() => open(n)}
                />
              </View>
            )
          }}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    padding: Space[4],
    gap: Space[2],
    width: "100%",
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: "center",
  },
  row: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
})
