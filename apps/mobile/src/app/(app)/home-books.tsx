import { router } from "expo-router"
import * as React from "react"
import { ScrollView, StyleSheet, View } from "react-native"

import {
  ErrorState,
  Icon,
  ListGroup,
  ListItem,
  SectionHeader,
  SheetHeader,
  SkeletonRows,
  SwitchRow,
  Text,
} from "@/components/ui"
import { Space } from "@/constants/theme"
import { useCashbooks } from "@/features/cashbook"
import { useTheme } from "@/hooks/use-theme"
import { haptic } from "@/lib/haptics"
import { useHomeStore } from "@/stores/home-store"

/**
 * Home's cashbook card: pick the book it shows (or All), and choose which
 * books All adds up. Leave out a book whose money is also recorded in
 * another one (say, a Salary book that collects what Personal already
 * has), so All doesn't count it twice. Kept on this phone.
 */
export default function HomeBooksScreen() {
  const t = useTheme()
  const books = useCashbooks()
  const picked = useHomeStore((s) => s.walletBook)
  const excluded = useHomeStore((s) => s.walletExcluded)
  const pick = useHomeStore((s) => s.setWalletBook)
  const setCounted = useHomeStore((s) => s.setCounted)
  const list = books.data ?? []
  const current = list.some((b) => b.id === picked) ? picked : null

  const choose = (id: string | null) => {
    haptic.selection()
    pick(id)
    router.back()
  }
  const tick = (on: boolean) =>
    on ? <Icon name="check" size={20} tone="primary" /> : null

  return (
    <View style={[styles.flex, { backgroundColor: t.surface }]}>
      <SheetHeader title="Books on Home" onClose={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        {books.error && !books.data ? (
          <ErrorState
            compact
            error={books.error}
            onRetry={() => void books.refetch()}
          />
        ) : !books.data ? (
          <SkeletonRows rows={4} />
        ) : (
          <>
            <SectionHeader title="Show" />
            <ListGroup>
              <ListItem
                title="All books"
                subtitle={
                  excluded.some((id) => list.some((b) => b.id === id))
                    ? "The books you count below"
                    : "Every book"
                }
                trailing={tick(current === null)}
                selected={current === null}
                onPress={() => choose(null)}
              />
              {list.map((b) => (
                <ListItem
                  key={b.id}
                  title={b.name}
                  subtitle={b.currency}
                  trailing={tick(current === b.id)}
                  selected={current === b.id}
                  onPress={() => choose(b.id)}
                />
              ))}
            </ListGroup>

            <SectionHeader title="Count in All" />
            <Text variant="callout" tone="muted" style={styles.help}>
              Turn off a book whose money is also in another book, so All
              doesn&apos;t count it twice. You can still pick it on its own.
            </Text>
            <ListGroup>
              {list.map((b) => (
                <SwitchRow
                  key={b.id}
                  title={b.name}
                  subtitle={b.currency}
                  value={!excluded.includes(b.id)}
                  onValueChange={(v) => setCounted(b.id, v)}
                />
              ))}
            </ListGroup>
          </>
        )}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: Space[4], paddingBottom: Space[8], gap: Space[2] },
  help: { paddingHorizontal: Space[1], paddingBottom: Space[1] },
})
