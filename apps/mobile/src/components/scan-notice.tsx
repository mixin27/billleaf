import type { ReceiptScanWarning } from "@workspace/contracts"
import { StyleSheet, View } from "react-native"

import { Badge, Button, Text } from "@/components/ui"
import { Radius, Space } from "@/constants/theme"
import { useFeature } from "@/features/me"
import { useTheme } from "@/hooks/use-theme"

/**
 * Under a receipt photo: "Fill from photo" (ADR-0028) before a scan, and
 * what it filled (plus any warnings) after.
 */
export function ScanNotice({
  scansLeft,
  scanning,
  filled,
  warnings,
  onScan,
}: {
  scansLeft: number | null
  scanning: boolean
  /** Labels of the fields the scan filled, once it ran. */
  filled: string[] | null
  warnings: ReceiptScanWarning[]
  onScan: () => void
}) {
  const t = useTheme()
  const beta = useFeature("receiptScanning").beta
  if (filled) {
    return (
      <View
        style={[styles.box, { backgroundColor: t.primarySoft }]}
        accessibilityLiveRegion="polite"
      >
        <Text variant="callout" style={{ color: t.inText }}>
          {filled.length
            ? `Filled from the receipt: ${filled.join(", ")}. Check before saving.`
            : "Nothing could be read from this photo. Fill it in yourself."}
        </Text>
        {warnings.map((w) => (
          <Text key={w.code} variant="caption" tone="muted">
            {w.message}
          </Text>
        ))}
      </View>
    )
  }
  return (
    <View style={styles.row}>
      <Button
        title={scanning ? "Reading receipt…" : "Fill from photo"}
        icon="scan"
        variant="tonal"
        size="sm"
        fullWidth={false}
        loading={scanning}
        disabled={scansLeft === 0}
        onPress={onScan}
      />
      {beta ? <Badge label="Beta" tone="info" /> : null}
      <Text variant="caption" tone="muted" style={styles.flex}>
        {scansLeft === 0
          ? "No scans left this month on your plan."
          : scansLeft !== null
            ? `${scansLeft} left this month`
            : "Reads the amount, date and shop"}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  box: { gap: Space[1], padding: Space[3], borderRadius: Radius.md },
  row: { flexDirection: "row", alignItems: "center", gap: Space[3] },
  flex: { flex: 1 },
})
