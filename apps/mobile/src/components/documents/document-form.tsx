import {
  depositAmount,
  discountLabel,
  lineAmounts,
  formatMoney,
  parseDiscount,
  toApiLines,
} from "@workspace/contracts"

import { router } from "expo-router"
import * as React from "react"
import { StyleSheet, View } from "react-native"

import {
  Card,
  DateField,
  IconTile,
  KeyValue,
  ListGroup,
  ListItem,
  SectionHeader,
  SegmentedControl,
  Text,
  TextField,
} from "@/components/ui"
import { Space } from "@/constants/theme"
import { useDashboard } from "@/features/dashboard"
import { useWorkspaceProfile } from "@/features/workspaces"
import { normalizeAmount } from "@/lib/amount"
import { draftTotals } from "@/lib/document-payload"
import { type DocumentDraft, useDocumentDraft } from "@/stores/document-draft"

const DISCOUNTS = [
  { value: "none", label: "None" },
  { value: "percent", label: "%" },
  { value: "amount", label: "Amount" },
] as const

/**
 * The invoice or quote being written (the draft in `useDocumentDraft`):
 * client, title, dates, lines, discount, notes and terms, with live
 * totals. The screen around it starts the draft and saves it.
 */
export function DocumentForm({ draft: d }: { draft: DocumentDraft }) {
  const patch = useDocumentDraft((s) => s.patch)
  const profile = useWorkspaceProfile()
  const dashboard = useDashboard().data?.today
  const today = dashboard ?? new Date().toISOString().slice(0, 10)
  const locale =
    profile.data?.locale ?? Intl.DateTimeFormat().resolvedOptions().locale
  const money = (amount: number) =>
    formatMoney({ amount, currency: d.currency }, locale)
  const totals = draftTotals(d)
  const discount = parseDiscount(d.discount, d.currency, normalizeAmount)
  const isQuote = d.kind === "quote"
  const deposit = parseDiscount(d.deposit, d.currency, normalizeAmount)
  const depositDue = depositAmount(totals.total, deposit ?? null)

  return (
    <View style={styles.form}>
      <ListGroup>
        <ListItem
          title={d.clientName ?? "Pick a client"}
          subtitle={d.clientId ? `In ${d.currency}` : "Who it's for"}
          leading={
            <IconTile
              icon="people"
              tone={d.clientId ? "primary" : "neutral"}
              size={32}
            />
          }
          chevron
          accessibilityLabel={
            d.clientName ? `Client: ${d.clientName}. Change` : "Pick a client"
          }
          onPress={() => router.push("/client-pick")}
        />
      </ListGroup>

      <TextField
        label="Title (optional)"
        value={d.title}
        onChangeText={(title) => patch({ title })}
        placeholder={isQuote ? "Website redesign" : "March retainer"}
      />

      <DateField
        label="Issue date"
        value={d.issueDate || null}
        onChange={(v) => patch({ issueDate: v ?? "" })}
        today={today}
        locale={locale}
        optional
      />
      <View style={styles.gapSm}>
        <DateField
          label={isQuote ? "Valid until" : "Due date"}
          value={d.endDate || null}
          onChange={(v) => patch({ endDate: v ?? "" })}
          today={today}
          locale={locale}
          optional
        />
        {!d.endDate ? (
          <Text variant="caption" tone="muted">
            {isQuote
              ? "Leave empty to use your workspace's default."
              : "Leave empty to use the payment terms."}
          </Text>
        ) : null}
      </View>

      <View>
        <SectionHeader
          title="Lines"
          action={{
            label: "Add line",
            onPress: () => router.push("/line-edit"),
          }}
        />
        {d.lines.length ? (
          <ListGroup>
            {d.lines.map((l, i) => {
              const parsed = toApiLines([l], d.currency, normalizeAmount)?.[0]
              const a = parsed ? lineAmounts(parsed) : null
              const sub = parsed
                ? `${parsed.quantity} × ${money(parsed.unitPrice)}${parsed.taxRateBps ? ` · ${parsed.taxRateBps / 100}% tax` : ""}`
                : "Needs a quantity and a price"
              return (
                <ListItem
                  key={i}
                  title={l.description.trim() || "No description"}
                  subtitle={sub}
                  trailing={
                    <Text variant="bodyStrong">
                      {a ? money(a.amount) : "–"}
                    </Text>
                  }
                  titleLines={2}
                  accessibilityLabel={`${l.description.trim() || "No description"}, ${sub}${a ? `, total ${money(a.amount)}` : ""}`}
                  accessibilityHint="Edit the line"
                  onPress={() =>
                    router.push({
                      pathname: "/line-edit",
                      params: { index: String(i) },
                    })
                  }
                />
              )
            })}
          </ListGroup>
        ) : (
          <Card onPress={() => router.push("/line-edit")}>
            <Text variant="callout" tone="muted">
              No lines yet. Add what you're charging for.
            </Text>
          </Card>
        )}
      </View>

      <View style={styles.gapSm}>
        <Text variant="label" tone="muted">
          Discount
        </Text>
        <SegmentedControl
          options={[...DISCOUNTS]}
          value={d.discount.discountType}
          onChange={(discountType) =>
            patch({ discount: { ...d.discount, discountType } })
          }
        />
        {d.discount.discountType !== "none" ? (
          <TextField
            label={
              d.discount.discountType === "percent"
                ? "Discount %"
                : `Discount (${d.currency})`
            }
            value={d.discount.discountValue}
            onChangeText={(discountValue) =>
              patch({ discount: { ...d.discount, discountValue } })
            }
            keyboardType="decimal-pad"
            error={
              d.discount.discountValue.trim() && discount === undefined
                ? d.discount.discountType === "percent"
                  ? "Between 0.01 and 100"
                  : "Enter an amount"
                : undefined
            }
          />
        ) : null}
      </View>

      {isQuote ? (
        <View style={styles.gapSm}>
          <Text variant="label" tone="muted">
            Deposit due on acceptance
          </Text>
          <SegmentedControl
            options={[...DISCOUNTS]}
            value={d.deposit.discountType}
            onChange={(discountType) =>
              patch({ deposit: { ...d.deposit, discountType } })
            }
          />
          {d.deposit.discountType !== "none" ? (
            <TextField
              label={
                d.deposit.discountType === "percent"
                  ? "Deposit %"
                  : `Deposit (${d.currency})`
              }
              value={d.deposit.discountValue}
              onChangeText={(discountValue) =>
                patch({ deposit: { ...d.deposit, discountValue } })
              }
              keyboardType="decimal-pad"
              error={
                d.deposit.discountValue.trim() && deposit === undefined
                  ? d.deposit.discountType === "percent"
                    ? "Between 0.01 and 100"
                    : "Enter an amount"
                  : undefined
              }
            />
          ) : null}
          {depositDue > 0 ? (
            <Text variant="caption" tone="muted">
              {`${money(depositDue)} is invoiced when the client accepts, and comes off the final invoice once paid.`}
            </Text>
          ) : null}
        </View>
      ) : null}

      <TextField
        label="Notes (optional)"
        value={d.notes}
        onChangeText={(notes) => patch({ notes })}
        multiline
        placeholder="Shown on the document"
      />
      <TextField
        label={isQuote ? "Terms (optional)" : "Payment terms (optional)"}
        value={d.terms}
        onChangeText={(terms) => patch({ terms })}
        multiline
        placeholder="Leave empty for your workspace's default"
      />

      <Card>
        <KeyValue label="Subtotal" value={money(totals.subtotal)} />
        {totals.discountTotal ? (
          <KeyValue
            label={
              discount && discountLabel(discount)
                ? `Discount (${discountLabel(discount)})`
                : "Discount"
            }
            value={`−${money(totals.discountTotal)}`}
          />
        ) : null}
        {totals.taxTotal ? (
          <KeyValue label="Tax" value={money(totals.taxTotal)} />
        ) : null}
        <KeyValue
          label="Total"
          value={<Text variant="bodyStrong">{money(totals.total)}</Text>}
        />
      </Card>
    </View>
  )
}

const styles = StyleSheet.create({
  form: { gap: Space[5] },
  gapSm: { gap: Space[2] },
})
