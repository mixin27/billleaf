import { useQueryClient } from "@tanstack/react-query"
import { router } from "expo-router"
import * as React from "react"
import { ScrollView, StyleSheet, View } from "react-native"

import { useOnline } from "@/components/nav/offline-banner"
import {
  Button,
  confirm,
  EmptyState,
  Icon,
  ListGroup,
  ListItem,
  SectionHeader,
  SheetHeader,
  Text,
  toast,
} from "@/components/ui"
import { Space } from "@/constants/theme"
import { useTheme } from "@/hooks/use-theme"
import {
  discardChange,
  type OfflineChange,
  retryChange,
  sinceLabel,
  useLastSynced,
  useOfflineChanges,
} from "@/lib/offline"

/**
 * Changes made offline (ADR-0020, O3): what's still waiting to sync, and
 * what Billleaf refused, each with Retry or Discard. Opened from the
 * offline strip and from Account.
 */
export default function SyncScreen() {
  const t = useTheme()
  const qc = useQueryClient()
  const online = useOnline()
  const changes = useOfflineChanges(qc)
  const last = useLastSynced(qc)
  const waiting = changes.filter((c) => c.status === "waiting")
  const failed = changes.filter((c) => c.status === "failed")

  const discard = async (c: OfflineChange) => {
    const ok = await confirm({
      title: c.conflict ? "Keep the other version?" : "Discard this change?",
      message: c.conflict
        ? "Your offline change won't be saved; the version from the other device stays."
        : `${c.title} won't be saved. What's in Billleaf stays as it is.`,
      confirmLabel: c.conflict ? "Keep theirs" : "Discard",
      destructive: true,
    })
    if (!ok) return
    discardChange(qc, c.mutationId)
    toast.info(c.conflict ? "Kept the other version" : "Change discarded")
  }

  const keepMine = async (c: OfflineChange) => {
    const ok = await confirm({
      title: "Use your version?",
      message:
        "Your offline change replaces what was saved from the other device.",
      confirmLabel: "Use mine",
    })
    if (!ok) return
    retryChange(qc, c.mutationId, { overwrite: true })
  }

  return (
    <View style={[styles.flex, { backgroundColor: t.surface }]}>
      <SheetHeader title="Offline changes" onClose={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text variant="callout" tone="muted">
          {`${online ? "Online" : "Offline"} · last synced ${
            last ? sinceLabel(last) : "not yet"
          }`}
        </Text>

        {changes.length === 0 ? (
          <EmptyState
            icon="cloudDone"
            title="Everything's synced"
            body="Changes you make offline wait here until they reach Billleaf."
          />
        ) : null}

        {failed.length ? (
          <View>
            <SectionHeader title={`Couldn't sync (${failed.length})`} />
            <ListGroup>
              {failed.map((c) => (
                <View key={c.mutationId} style={styles.failed}>
                  <ListItem
                    title={c.title}
                    titleLines={2}
                    subtitle={c.detail}
                    leading={<Icon name="alert" size={20} tone="warning" />}
                  />
                  <Text variant="callout" tone="muted" style={styles.why}>
                    {c.error}
                  </Text>
                  <View style={styles.actions}>
                    <View style={styles.flex}>
                      <Button
                        title={c.conflict ? "Keep theirs" : "Discard"}
                        variant="secondary"
                        size="sm"
                        onPress={() => void discard(c)}
                      />
                    </View>
                    <View style={styles.flex}>
                      <Button
                        title={c.conflict ? "Use mine" : "Retry"}
                        size="sm"
                        onPress={() =>
                          c.conflict
                            ? void keepMine(c)
                            : retryChange(qc, c.mutationId)
                        }
                      />
                    </View>
                  </View>
                </View>
              ))}
            </ListGroup>
          </View>
        ) : null}

        {waiting.length ? (
          <View>
            <SectionHeader title={`Waiting to sync (${waiting.length})`} />
            <ListGroup>
              {waiting.map((c) => (
                <ListItem
                  key={c.mutationId}
                  title={c.title}
                  titleLines={2}
                  subtitle={c.detail}
                  leading={<Icon name="cloudUpload" size={20} tone="warning" />}
                  trailing={
                    <Text variant="caption" tone="subtle">
                      {sinceLabel(c.at)}
                    </Text>
                  }
                />
              ))}
            </ListGroup>
            <Text variant="caption" tone="muted" style={styles.note}>
              {online
                ? "Sending now, in the order you made them."
                : "They sync by themselves, in order, when you're back online."}
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: Space[4], gap: Space[4], paddingBottom: Space[8] },
  failed: { paddingBottom: Space[3] },
  why: { paddingHorizontal: Space[4] },
  actions: {
    flexDirection: "row",
    gap: Space[3],
    paddingHorizontal: Space[4],
    paddingTop: Space[3],
  },
  note: { marginTop: Space[2] },
})
