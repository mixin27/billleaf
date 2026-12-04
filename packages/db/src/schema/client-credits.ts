import { bigint, index, pgTable, text, uuid } from "drizzle-orm/pg-core"

import { id, timestamps } from "./_shared.js"
import { organization, user } from "./auth.js"
import { clients } from "./clients.js"
import { invoices } from "./invoices.js"
import { payments } from "./payments.js"

/**
 * Money a client has prepaid (ADR-0029), as a ledger: the balance is the
 * sum of `amount` per client and currency. Rows are never edited.
 *
 * - `received` (+): a payment on a retainer or deposit invoice (`paymentId`)
 * - `applied` (−): used on an invoice (`invoiceId`)
 * - `released` (+): taken back off that invoice (`invoiceId`)
 * - `reversed` (−): the funding payment was refunded or voided (`paymentId`)
 * - `adjustment` (±): set by hand, with a note (e.g. an opening balance,
 *   or unused credit paid back to the client)
 */
export const clientCredits = pgTable(
  "client_credits",
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    clientId: uuid()
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    currency: text().notNull(),
    /** Signed, minor units. */
    amount: bigint({ mode: "number" }).notNull(),
    kind: text({
      enum: ["received", "applied", "released", "reversed", "adjustment"],
    }).notNull(),
    invoiceId: uuid().references(() => invoices.id, { onDelete: "restrict" }),
    paymentId: uuid().references(() => payments.id, { onDelete: "restrict" }),
    note: text(),
    createdBy: uuid().references(() => user.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index().on(t.workspaceId, t.clientId, t.currency),
    index().on(t.invoiceId),
    index().on(t.paymentId),
  ]
)
