import type {
  Expense,
  ExpensePaymentMethod,
  UpdateExpenseInput,
} from "@workspace/contracts"

/** What the expense form edits on a phone. */
export type ExpenseDraft = {
  spentOn: string
  /** Minor units. */
  amount: number
  vendor: string | null
  description: string | null
  categoryId: string | null
  paymentMethod: ExpensePaymentMethod
}

/**
 * Only the fields that changed. The API refuses any money field on an
 * expense that's on an invoice, even unchanged, so nothing is sent that
 * didn't change, and the amount never is for an invoiced one.
 */
export function expensePatch(
  original: Pick<
    Expense,
    | "spentOn"
    | "amount"
    | "vendor"
    | "description"
    | "categoryId"
    | "paymentMethod"
    | "invoiceId"
  >,
  draft: ExpenseDraft
): UpdateExpenseInput {
  const patch: UpdateExpenseInput = {}
  if (draft.spentOn !== original.spentOn) patch.spentOn = draft.spentOn
  if (draft.amount !== original.amount && !original.invoiceId)
    patch.amount = draft.amount
  if (draft.vendor !== original.vendor) patch.vendor = draft.vendor
  if (draft.description !== original.description)
    patch.description = draft.description
  if (draft.categoryId !== original.categoryId)
    patch.categoryId = draft.categoryId
  if (draft.paymentMethod !== original.paymentMethod)
    patch.paymentMethod = draft.paymentMethod
  return patch
}
