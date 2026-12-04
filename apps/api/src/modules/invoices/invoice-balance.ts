import { invoices } from "@workspace/db"
import { sql } from "drizzle-orm"

/**
 * The SQL twin of `invoiceSettled` / `invoiceDue` in contracts (ADR-0029):
 * paid + credited (credit notes) + applied (client credit). Every query
 * that needs an invoice's balance uses these, never its own sum.
 */
export const invoiceSettledSql = sql`(${invoices.amountPaid} + ${invoices.amountCredited} + ${invoices.amountApplied})`

/** What's still owed (may be negative only if data is inconsistent). */
export const invoiceDueSql = sql`(${invoices.total} - ${invoiceSettledSql})`
