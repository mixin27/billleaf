import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common"
import {
  type ClientCreditBalance,
  type ClientCreditKind,
  invoiceDue,
} from "@workspace/contracts"
import {
  clientCredits,
  clients,
  invoices,
  type Transaction,
} from "@workspace/db"
import { and, desc, eq, sum } from "drizzle-orm"

import { RequestContext } from "../../common/context/request-context.js"
import { InjectDb, type Database } from "../../core/database/database.module.js"

type Tx = Database | Transaction
type InvoiceRow = typeof invoices.$inferSelect

/**
 * The client credit ledger (ADR-0029). The only place that writes
 * `client_credits` or `invoices.amount_applied`. Callers pass their
 * transaction; balances are read with the client row locked so two
 * applications can't spend the same credit.
 */
@Injectable()
export class ClientCreditLedger {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly ctx: RequestContext
  ) {}

  get database() {
    return this.db
  }

  /** Lock the client row: serialises credit changes for that client. */
  private async lockClient(tx: Tx, clientId: string) {
    const [row] = await tx
      .select({ id: clients.id })
      .from(clients)
      .where(
        and(
          eq(clients.workspaceId, this.ctx.workspaceId),
          eq(clients.id, clientId)
        )
      )
      .for("update")
    if (!row) throw new NotFoundException("Client not found")
  }

  async balance(tx: Tx, clientId: string, currency: string): Promise<number> {
    const [r] = await tx
      .select({ n: sum(clientCredits.amount) })
      .from(clientCredits)
      .where(
        and(
          eq(clientCredits.workspaceId, this.ctx.workspaceId),
          eq(clientCredits.clientId, clientId),
          eq(clientCredits.currency, currency)
        )
      )
    return Number(r?.n ?? 0)
  }

  /** Every currency the client has credit history in, largest first. */
  async balances(
    clientId: string,
    tx: Tx = this.db
  ): Promise<ClientCreditBalance[]> {
    const rows = await tx
      .select({
        currency: clientCredits.currency,
        amount: sum(clientCredits.amount),
      })
      .from(clientCredits)
      .where(
        and(
          eq(clientCredits.workspaceId, this.ctx.workspaceId),
          eq(clientCredits.clientId, clientId)
        )
      )
      .groupBy(clientCredits.currency)
    return rows
      .map((r) => ({ currency: r.currency, amount: Number(r.amount ?? 0) }))
      .sort((a, b) => b.amount - a.amount)
  }

  async entries(clientId: string, limit = 100) {
    return this.db
      .select({
        id: clientCredits.id,
        kind: clientCredits.kind,
        amount: clientCredits.amount,
        currency: clientCredits.currency,
        invoiceId: clientCredits.invoiceId,
        invoiceNumber: invoices.number,
        paymentId: clientCredits.paymentId,
        note: clientCredits.note,
        createdAt: clientCredits.createdAt,
      })
      .from(clientCredits)
      .leftJoin(invoices, eq(invoices.id, clientCredits.invoiceId))
      .where(
        and(
          eq(clientCredits.workspaceId, this.ctx.workspaceId),
          eq(clientCredits.clientId, clientId)
        )
      )
      .orderBy(desc(clientCredits.createdAt), desc(clientCredits.id))
      .limit(limit)
  }

  private async add(
    tx: Tx,
    row: {
      clientId: string
      currency: string
      amount: number
      kind: ClientCreditKind
      invoiceId?: string | null
      paymentId?: string | null
      note?: string | null
    }
  ) {
    await tx.insert(clientCredits).values({
      workspaceId: this.ctx.workspaceId,
      createdBy: this.ctx.optionalUserId,
      invoiceId: null,
      paymentId: null,
      note: null,
      ...row,
    })
  }

  private async lockInvoice(tx: Tx, invoiceId: string): Promise<InvoiceRow> {
    const [inv] = await tx
      .select()
      .from(invoices)
      .where(
        and(
          eq(invoices.workspaceId, this.ctx.workspaceId),
          eq(invoices.id, invoiceId)
        )
      )
      .for("update")
    if (!inv) throw new NotFoundException("Invoice not found")
    return inv
  }

  /**
   * Use credit on an issued standard invoice: `amount`, or as much as the
   * credit and the amount due allow (`"max"`, for auto-apply). Returns
   * the amount applied (0 only with `"max"`).
   */
  async apply(
    tx: Tx,
    invoiceId: string,
    amount: number | "max",
    /** With `"max"`: use at most this much (a quote's deposit). */
    cap = Number.POSITIVE_INFINITY
  ): Promise<number> {
    const inv = await this.lockInvoice(tx, invoiceId)
    if (inv.status !== "issued")
      throw new ConflictException({
        message: "Credit can only be used on issued invoices",
        code: "invoice_not_issued",
      })
    if (inv.kind !== "standard")
      throw new ConflictException({
        message: "Credit can't be used on a retainer or deposit invoice",
        code: "invoice_kind_no_credit",
      })
    await this.lockClient(tx, inv.clientId)
    const available = await this.balance(tx, inv.clientId, inv.currency)
    const due = invoiceDue(inv)
    const use = amount === "max" ? Math.min(available, due, cap) : amount
    if (amount === "max" && use <= 0) return 0
    if (use > due)
      throw new BadRequestException({
        message: "That's more than the invoice's amount due",
        code: "credit_exceeds_due",
      })
    if (use > available)
      throw new BadRequestException({
        message: "The client doesn't have that much credit",
        code: "insufficient_credit",
      })
    await tx
      .update(invoices)
      .set({ amountApplied: inv.amountApplied + use, updatedAt: new Date() })
      .where(eq(invoices.id, inv.id))
    await this.add(tx, {
      clientId: inv.clientId,
      currency: inv.currency,
      amount: -use,
      kind: "applied",
      invoiceId: inv.id,
    })
    return use
  }

  /** Take all applied credit back off an invoice. Returns the amount. */
  async release(tx: Tx, invoiceId: string): Promise<number> {
    const inv = await this.lockInvoice(tx, invoiceId)
    if (inv.amountApplied <= 0)
      throw new ConflictException({
        message: "No credit is used on this invoice",
        code: "no_credit_applied",
      })
    await this.lockClient(tx, inv.clientId)
    await tx
      .update(invoices)
      .set({ amountApplied: 0, updatedAt: new Date() })
      .where(eq(invoices.id, inv.id))
    await this.add(tx, {
      clientId: inv.clientId,
      currency: inv.currency,
      amount: inv.amountApplied,
      kind: "released",
      invoiceId: inv.id,
    })
    return inv.amountApplied
  }

  async adjust(
    tx: Tx,
    clientId: string,
    input: { currency: string; amount: number; note: string }
  ) {
    await this.lockClient(tx, clientId)
    await this.add(tx, { clientId, ...input, kind: "adjustment" })
  }

  /** A payment was recorded: on a retainer/deposit invoice it becomes credit. */
  async paymentRecorded(
    tx: Tx,
    invoice: Pick<InvoiceRow, "id" | "kind" | "clientId" | "currency">,
    payment: { id: string; amount: number }
  ) {
    if (invoice.kind === "standard") return
    await this.lockClient(tx, invoice.clientId)
    await this.add(tx, {
      clientId: invoice.clientId,
      currency: invoice.currency,
      amount: payment.amount,
      kind: "received",
      invoiceId: invoice.id,
      paymentId: payment.id,
    })
  }

  /**
   * A payment is being refunded or voided: credit it funded comes off,
   * refused when that credit is already used.
   */
  async paymentReversed(
    tx: Tx,
    invoice: Pick<InvoiceRow, "id" | "kind" | "clientId" | "currency">,
    payment: { id: string; amount: number }
  ) {
    if (invoice.kind === "standard") return
    await this.lockClient(tx, invoice.clientId)
    const available = await this.balance(tx, invoice.clientId, invoice.currency)
    if (available < payment.amount)
      throw new ConflictException({
        message:
          "Part of this payment's credit is already used on invoices. Remove the credit from those invoices first.",
        code: "credit_in_use",
      })
    await this.add(tx, {
      clientId: invoice.clientId,
      currency: invoice.currency,
      amount: -payment.amount,
      kind: "reversed",
      invoiceId: invoice.id,
      paymentId: payment.id,
    })
  }
}
