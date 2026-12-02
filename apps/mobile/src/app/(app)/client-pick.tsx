import { router, useLocalSearchParams } from "expo-router"
import * as React from "react"
import { ScrollView, StyleSheet, View } from "react-native"

import {
  Avatar,
  initialsOf,
  ErrorState,
  Icon,
  KeyboardAvoid,
  ListGroup,
  ListItem,
  SearchField,
  SheetHeader,
  SkeletonRows,
  Text,
} from "@/components/ui"
import { Space } from "@/constants/theme"
import { useClients } from "@/features/clients"
import { useWorkspaceProfile } from "@/features/workspaces"
import { useTheme } from "@/hooks/use-theme"
import { useContractDraft } from "@/stores/contract-draft"
import { useDocumentDraft } from "@/stores/document-draft"

/**
 * Pick the client of the invoice or quote being written (it takes the
 * client's currency, else the workspace's), or, with `?for=contract`, of
 * the contract (its quote and project are cleared: they were the old
 * client's).
 */
export default function ClientPickScreen() {
  const t = useTheme()
  const [query, setQuery] = React.useState("")
  const [q, setQ] = React.useState("")
  React.useEffect(() => {
    const id = setTimeout(() => setQ(query.trim()), 250)
    return () => clearTimeout(id)
  }, [query])
  const clients = useClients(q)
  const profile = useWorkspaceProfile()
  const forContract =
    useLocalSearchParams<{ for?: string }>().for === "contract"
  const docClient = useDocumentDraft((s) => s.draft?.clientId)
  const contractClient = useContractDraft((s) => s.draft?.clientId)
  const current = forContract ? contractClient : docClient
  const patchDoc = useDocumentDraft((s) => s.patch)
  const patchContract = useContractDraft((s) => s.patch)
  const items = clients.data?.items ?? []

  return (
    <View style={[styles.flex, { backgroundColor: t.surface }]}>
      <SheetHeader title="Client" onClose={() => router.back()} />
      <KeyboardAvoid>
        <View style={styles.search}>
          <SearchField
            value={query}
            onChangeText={setQuery}
            placeholder="Search clients"
          />
        </View>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {clients.error && !clients.data ? (
            <ErrorState
              compact
              error={clients.error}
              onRetry={() => void clients.refetch()}
            />
          ) : !clients.data ? (
            <SkeletonRows rows={4} />
          ) : !items.length ? (
            <Text variant="callout" tone="muted" style={styles.empty}>
              {q
                ? "No matching clients."
                : "No clients yet. Add one on the web."}
            </Text>
          ) : (
            <ListGroup>
              {items.map((c) => {
                const selected = c.id === current
                return (
                  <ListItem
                    key={c.id}
                    title={c.name}
                    subtitle={c.email ?? undefined}
                    leading={<Avatar label={initialsOf(c.name)} size={32} />}
                    trailing={
                      selected ? (
                        <Icon name="check" size={20} tone="primary" />
                      ) : null
                    }
                    selected={selected}
                    onPress={() => {
                      if (forContract) {
                        if (c.id !== current)
                          patchContract({
                            clientId: c.id,
                            clientName: c.name,
                            quoteId: null,
                            projectId: null,
                          })
                      } else
                        patchDoc({
                          clientId: c.id,
                          clientName: c.name,
                          currency:
                            c.currency ??
                            profile.data?.defaultCurrency ??
                            "USD",
                        })
                      router.back()
                    }}
                  />
                )
              })}
            </ListGroup>
          )}
        </ScrollView>
      </KeyboardAvoid>
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  search: { paddingHorizontal: Space[4], paddingVertical: Space[2] },
  content: { padding: Space[4], paddingTop: 0, paddingBottom: Space[8] },
  empty: { paddingTop: Space[2] },
})
