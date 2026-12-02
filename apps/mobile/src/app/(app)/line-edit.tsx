import {
  formatMoney,
  lineAmounts,
  type LineFormValues,
  toApiLines,
} from "@workspace/contracts"
import { router, useLocalSearchParams } from "expo-router"
import * as React from "react"
import { ScrollView, StyleSheet, View } from "react-native"

import {
  Button,
  IconButton,
  KeyboardAvoid,
  SheetFooter,
  SheetHeader,
  Text,
  TextField,
} from "@/components/ui"
import { Space } from "@/constants/theme"
import { useWorkspaceProfile } from "@/features/workspaces"
import { useTheme } from "@/hooks/use-theme"
import { normalizeAmount } from "@/lib/amount"
import { newLine, useDocumentDraft } from "@/stores/document-draft"

/**
 * One line of the invoice or quote being written: `?index=n` edits line
 * n, without it a new line is added. Delete and duplicate are here too.
 */
export default function LineEditScreen() {
  const t = useTheme()
  const params = useLocalSearchParams<{ index?: string }>()
  const draft = useDocumentDraft((s) => s.draft)
  const setLine = useDocumentDraft((s) => s.setLine)
  const addLine = useDocumentDraft((s) => s.addLine)
  const locale =
    useWorkspaceProfile().data?.locale ??
    Intl.DateTimeFormat().resolvedOptions().locale
  const index = params.index !== undefined ? Number(params.index) : null
  const existing = index !== null ? draft?.lines[index] : undefined
  const [line, setValues] = React.useState<LineFormValues>(
    () => existing ?? newLine(draft ?? { taxBps: 0 })
  )
  const [touched, setTouched] = React.useState(false)
  const set = (k: keyof LineFormValues) => (v: string) =>
    setValues((l) => ({ ...l, [k]: v }))

  // The editor was closed under us (process restart): nothing to edit.
  React.useEffect(() => {
    if (!draft) router.back()
  }, [draft])
  if (!draft) return null

  const currency = draft.currency
  const parsed = toApiLines([line], currency, normalizeAmount)?.[0] ?? null
  const amounts = parsed ? lineAmounts(parsed) : null
  const money = (amount: number) => formatMoney({ amount, currency }, locale)

  const save = () => {
    setTouched(true)
    if (!parsed) return
    if (index === null) addLine(line)
    else setLine(index, line)
    router.back()
  }

  return (
    <View style={[styles.flex, { backgroundColor: t.surface }]}>
      <SheetHeader
        title={index === null ? "New line" : "Edit line"}
        onClose={() => router.back()}
        trailing={
          index !== null ? (
            <View style={styles.actions}>
              <IconButton
                icon="copy"
                label="Duplicate line"
                onPress={() => {
                  // Keeps this line's edits, and adds a copy after the rest.
                  setLine(index, line)
                  addLine(line)
                  router.back()
                }}
              />
              <IconButton
                icon="trash"
                label="Delete line"
                tone="out"
                onPress={() => {
                  setLine(index, null)
                  router.back()
                }}
              />
            </View>
          ) : null
        }
      />
      <KeyboardAvoid>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <TextField
            label="Description"
            value={line.description}
            onChangeText={set("description")}
            placeholder="Website design"
            multiline
            autoFocus={index === null}
            error={
              touched && !line.description.trim()
                ? "Describe the work"
                : undefined
            }
          />
          <View style={styles.row}>
            <View style={styles.cell}>
              <TextField
                label="Quantity"
                value={line.quantity}
                onChangeText={set("quantity")}
                keyboardType="decimal-pad"
                selectTextOnFocus
              />
            </View>
            <View style={styles.cell}>
              <TextField
                label={`Price (${currency})`}
                value={line.unitPrice}
                onChangeText={set("unitPrice")}
                keyboardType="decimal-pad"
                placeholder="0"
              />
            </View>
          </View>
          <TextField
            label="Tax %"
            value={line.taxRate}
            onChangeText={set("taxRate")}
            keyboardType="decimal-pad"
            placeholder="0"
          />
          {touched && !parsed && line.description.trim() ? (
            <Text variant="callout" tone="out">
              Check the quantity, price and tax.
            </Text>
          ) : null}
          <View
            style={[styles.total, { borderColor: t.border }]}
            accessible
            accessibilityLabel={
              amounts
                ? `Line total ${money(amounts.amount + amounts.taxAmount)}`
                : undefined
            }
          >
            <Text variant="callout" tone="muted">
              {amounts && amounts.taxAmount
                ? `${money(amounts.amount)} + ${money(amounts.taxAmount)} tax`
                : "Line total"}
            </Text>
            <Text variant="bodyStrong">
              {amounts ? money(amounts.amount + amounts.taxAmount) : "–"}
            </Text>
          </View>
        </ScrollView>
        <SheetFooter>
          <Button
            title={index === null ? "Add line" : "Save line"}
            onPress={save}
          />
        </SheetFooter>
      </KeyboardAvoid>
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: Space[4], gap: Space[4], paddingBottom: Space[8] },
  row: { flexDirection: "row", gap: Space[3] },
  cell: { flex: 1 },
  actions: { flexDirection: "row", gap: Space[1] },
  total: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Space[3],
  },
})
