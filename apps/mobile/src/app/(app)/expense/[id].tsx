import { EXPENSE_PAYMENT_METHOD_LABELS } from "@workspace/contracts"
import { Image } from "expo-image"
import { router, useLocalSearchParams } from "expo-router"
import * as WebBrowser from "expo-web-browser"
import { Pressable, ScrollView, StyleSheet, View } from "react-native"

import {
  Amount,
  Badge,
  Button,
  confirm,
  EmptyState,
  ErrorState,
  Icon,
  KeyValue,
  ListGroup,
  SectionHeader,
  SheetFooter,
  SheetHeader,
  SkeletonRows,
  Text,
  toast,
} from "@/components/ui"
import { Radius, Space } from "@/constants/theme"
import { useDeleteExpense, useExpense } from "@/features/expenses"
import { useMe } from "@/features/me"
import { useWorkspaceProfile } from "@/features/workspaces"
import { useTheme } from "@/hooks/use-theme"
import { ApiError, errorMessage } from "@/lib/api"

/**
 * One expense: the amount, its details and the receipt, with Edit and
 * Delete when your role allows. One on an invoice can't be deleted.
 */
export default function ExpenseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const t = useTheme()
  const query = useExpense(id)
  const e = query.data
  const me = useMe()
  const remove = useDeleteExpense()
  const can = (p: string) => me.data?.permissions.includes(p as never) ?? false
  const locale =
    useWorkspaceProfile().data?.locale ??
    Intl.DateTimeFormat().resolvedOptions().locale

  const open = (url: string) =>
    void WebBrowser.openBrowserAsync(url).catch((err) =>
      toast.error(errorMessage(err))
    )

  if (!e) {
    const gone = query.error instanceof ApiError && query.error.status === 404
    return (
      <View style={[styles.flex, { backgroundColor: t.surface }]}>
        <SheetHeader title="Expense" onClose={() => router.back()} />
        <View style={styles.content}>
          {gone ? (
            <EmptyState
              icon="receipt"
              title="Expense not found"
              body="It may have been deleted, here or on the web."
            />
          ) : query.error ? (
            <ErrorState
              error={query.error}
              onRetry={() => void query.refetch()}
            />
          ) : (
            <SkeletonRows rows={4} />
          )}
        </View>
      </View>
    )
  }

  const askDelete = async () => {
    const ok = await confirm({
      title: "Delete this expense?",
      message: e.receipt
        ? "The expense and its receipt are removed. This can't be undone."
        : "This can't be undone.",
      confirmLabel: "Delete",
      destructive: true,
    })
    if (!ok) return
    remove.mutate(e.id, {
      onSuccess: () => {
        toast.success("Expense deleted")
        router.back()
      },
      onError: (err) => toast.error(errorMessage(err)),
    })
  }
  const canEdit = can("expense.update")
  const canDelete = can("expense.delete") && !e.invoiceId

  const date = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${e.spentOn}T00:00:00Z`))
  const image = e.receipt?.contentType.startsWith("image/")

  return (
    <View style={[styles.flex, { backgroundColor: t.surface }]}>
      <SheetHeader title="Expense" onClose={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <Amount
            value={e.amount}
            currency={e.currency}
            locale={locale}
            size="xl"
          />
          <Text variant="callout" tone="muted">
            {`${e.currency} · ${date}`}
          </Text>
          {e.billable ? (
            <Badge
              label={
                e.invoiceNumber ? `Billed on ${e.invoiceNumber}` : "Billable"
              }
              tone="info"
            />
          ) : null}
        </View>

        <ListGroup>
          <KeyValue label="Paid to" value={e.vendor ?? ""} />
          <KeyValue label="Category" value={e.categoryName ?? ""} />
          <KeyValue
            label="Paid with"
            value={EXPENSE_PAYMENT_METHOD_LABELS[e.paymentMethod]}
          />
          {e.reference ? (
            <KeyValue label="Reference" value={e.reference} />
          ) : null}
          {e.taxAmount ? (
            <KeyValue
              label="Tax included"
              value={
                <Amount
                  value={e.taxAmount}
                  currency={e.currency}
                  locale={locale}
                  size="s"
                />
              }
            />
          ) : null}
          {e.clientName ? (
            <KeyValue label="Client" value={e.clientName} />
          ) : null}
          {e.projectName ? (
            <KeyValue label="Project" value={e.projectName} />
          ) : null}
          {e.description ? (
            <KeyValue label="Note" value={e.description} stacked />
          ) : null}
        </ListGroup>

        <View>
          <SectionHeader title="Receipt" />
          {e.receipt ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Open the receipt, ${e.receipt.filename}`}
              onPress={() => open(e.receipt!.url)}
              style={[
                styles.receipt,
                { borderColor: t.border, backgroundColor: t.surfaceMuted },
              ]}
            >
              {image ? (
                <Image
                  source={{ uri: e.receipt.url }}
                  style={styles.image}
                  contentFit="cover"
                />
              ) : (
                <View style={styles.file}>
                  <Icon name="attach" size={24} tone="muted" />
                  <Text variant="label" numberOfLines={2}>
                    {e.receipt.filename}
                  </Text>
                </View>
              )}
            </Pressable>
          ) : (
            <Text variant="callout" tone="muted">
              {canEdit
                ? "No receipt attached. Add one with Edit."
                : "No receipt attached."}
            </Text>
          )}
        </View>
        {e.invoiceId && can("expense.delete") ? (
          <Text variant="caption" tone="muted">
            {`It's on ${e.invoiceNumber ?? "an invoice"}, so it can't be deleted. Delete the draft or void the invoice on the web first.`}
          </Text>
        ) : null}
      </ScrollView>
      {canEdit || canDelete ? (
        <SheetFooter>
          {canEdit ? (
            <Button
              title="Edit"
              icon="edit"
              onPress={() =>
                router.push({ pathname: "/expense-edit", params: { id: e.id } })
              }
            />
          ) : null}
          {canDelete ? (
            <Button
              title="Delete"
              icon="trash"
              variant="danger"
              loading={remove.isPending}
              onPress={() => void askDelete()}
            />
          ) : null}
        </SheetFooter>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: Space[4], gap: Space[4], paddingBottom: Space[8] },
  hero: { alignItems: "center", gap: Space[1], paddingVertical: Space[4] },
  receipt: {
    borderWidth: 1,
    borderRadius: Radius.lg,
    overflow: "hidden",
    aspectRatio: 3 / 4,
    maxHeight: 420,
  },
  image: { width: "100%", height: "100%" },
  file: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: Space[2],
    padding: Space[4],
  },
})
