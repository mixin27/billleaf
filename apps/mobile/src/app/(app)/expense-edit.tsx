import { router, useLocalSearchParams } from "expo-router"
import { StyleSheet, View } from "react-native"

import { ExpenseForm } from "@/components/expense-form"
import { ErrorState, SheetHeader, SkeletonRows } from "@/components/ui"
import { Space } from "@/constants/theme"
import { useExpense } from "@/features/expenses"
import { useTheme } from "@/hooks/use-theme"

/** Edit an expense: `/expense-edit?id=…`, opened from its detail sheet. */
export default function EditExpenseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const t = useTheme()
  const expense = useExpense(id)

  // Fresh data only: editing from a stale copy could undo someone's change.
  if (expense.data && !expense.isPlaceholderData)
    return <ExpenseForm key={expense.data.id} expense={expense.data} />

  return (
    <View style={[styles.flex, { backgroundColor: t.surface }]}>
      <SheetHeader title="Edit expense" onClose={() => router.back()} />
      <View style={styles.content}>
        {expense.error ? (
          <ErrorState
            error={expense.error}
            onRetry={() => void expense.refetch()}
          />
        ) : (
          <SkeletonRows rows={4} />
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: Space[4] },
})
