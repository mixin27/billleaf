# ADR-0029: Client credit and retainers as a ledger

- **Status:** Accepted
- **Date:** 2026-12-04
- **Deciders:** Founder / lead engineer

## Context

Freelancers take money up front: a monthly retainer, or a deposit before
work starts (PR 6). Billleaf had no way to hold that money for a client.
A payment belongs to exactly one invoice, overpaying is refused, line
prices can't be negative, and "amount due = total − paid − credited" was
written out separately in about eight places (API, SQL, PDFs, web, portal,
mobile).

## Decision

**A ledger of client credit.** `client_credits` rows (workspace, client,
currency, signed amount, kind, optional invoice / payment, note) are never
edited; the balance is their sum per client and currency.

| kind         | sign | when                                                        |
| ------------ | ---- | ----------------------------------------------------------- |
| `received`   | +    | a payment on a `retainer` or `deposit` invoice is recorded  |
| `applied`    | −    | credit is used on an issued standard invoice                |
| `released`   | +    | that credit is taken back off the invoice                   |
| `reversed`   | −    | the funding payment is refunded or voided                   |
| `adjustment` | ±    | set by hand with a note (opening balance, credit paid back) |

**Invoices** get `kind` (`standard | retainer | deposit`) and
`amount_applied`. The balance is now
`total − amount_paid − amount_credited − amount_applied`, written once in
contracts (`invoiceSettled`, `invoiceDue`, used by `invoiceState` and
`splitCredit`) and once in SQL (`invoiceSettledSql` / `invoiceDueSql` in
`apps/api/src/modules/invoices/invoice-balance.ts`). Every list filter,
dashboard figure, reminder query, PDF and app uses those.

**How money moves:**

- A payment on a retainer/deposit invoice is real cash: it's a payment with
  a receipt like any other, and it also adds `received` credit. Cash-basis
  income counts it once, when received.
- Applying credit (`POST /v1/invoices/{id}/apply-credit`, `payment.record`)
  is not a payment: no receipt, no income, nothing counted twice. It raises
  `amount_applied` and adds an `applied` row, in one transaction with the
  invoice and client rows locked. It can't exceed the balance or the amount
  due, and only standard invoices take credit.
- `DELETE /v1/invoices/{id}/credit` releases it again.
- Refunding or voiding a payment that funded credit is blocked when the
  client's balance in that currency is less than the payment: release the
  credit from invoices first. Voiding an invoice with applied credit is
  blocked the same way as one with payments.
- `clients.auto_apply_credit`: when on, issuing a standard invoice applies
  as much credit as is available.

**UI:** a Retainer card on the client (balances, history, Request top-up,
Adjust), Apply / Remove credit on invoices, a "Credit applied" row in
invoice PDFs and totals, and the client's credit in the portal.

## Consequences

- Deposits reuse this: a quote has an optional deposit (`deposit_type`
  percent | amount, `deposit_value`, computed `deposit_amount`). Accepting
  it makes a `deposit` invoice (a draft, or issued and emailed when the
  workspace sets `auto_send_deposit_invoices`). Its payment is credit; when
  the quote's standard invoice is issued, up to the deposit's paid amount is
  applied. `unique(quote_id)` on invoices became `unique(quote_id, kind)`.
  `QuotesService.onAccepted` hooks let the invoices module react without a
  module cycle (invoices already depend on quotes).
- The balance formula has one home in TypeScript and one in SQL; a new
  settlement source changes two functions, not eight places.
- A credit note on an invoice paid by credit reports its excess as a cash
  refund due (as before), not as credit returned. Turning that into credit
  is a follow-up.
- No new permissions: reading credit uses `payment.read`; applying,
  releasing and adjusting use `payment.record`; retainer invoices use
  `invoice.create`.

## Alternatives considered

- **Overpayments as credit** — needs payments without a single invoice and
  makes receipts ambiguous; a retainer invoice gives the client a document
  to pay against.
- **A stored balance column on clients** — simpler reads, but no history
  and easy to drift; the ledger is the audit trail.
- **Negative "credit" lines on invoices** — breaks the rule that line
  prices aren't negative and that issued totals are above zero.
