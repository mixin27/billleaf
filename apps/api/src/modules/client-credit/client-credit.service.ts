import { Injectable, NotFoundException } from "@nestjs/common"
import type {
  ClientCredit,
  CreateRetainerInvoiceInput,
  CreditAdjustmentInput,
  Invoice,
} from "@workspace/contracts"

import { AuditService } from "../../iam/audit/audit.service.js"
import { ClientsRepository } from "../clients/clients.repository.js"
import { InvoicesService } from "../invoices/invoices.service.js"
import { WebhooksService } from "../webhooks/webhooks.service.js"
import { ClientCreditLedger } from "./client-credit-ledger.js"

/** The client credit routes (ADR-0029); the money moves in the ledger. */
@Injectable()
export class ClientCreditService {
  constructor(
    private readonly ledger: ClientCreditLedger,
    private readonly clients: ClientsRepository,
    private readonly invoices: InvoicesService,
    private readonly audit: AuditService,
    private readonly webhooks: WebhooksService
  ) {}

  private async client(id: string) {
    const client = await this.clients.findById(id)
    if (!client) throw new NotFoundException("Client not found")
    return client
  }

  async get(clientId: string): Promise<ClientCredit> {
    const client = await this.client(clientId)
    const [balances, entries] = await Promise.all([
      this.ledger.balances(clientId),
      this.ledger.entries(clientId),
    ])
    return {
      clientId,
      balances,
      entries: entries.map((e) => ({
        ...e,
        createdAt: e.createdAt.toISOString(),
      })),
      autoApplyCredit: client.autoApplyCredit,
    }
  }

  async adjust(
    clientId: string,
    input: CreditAdjustmentInput
  ): Promise<ClientCredit> {
    await this.client(clientId)
    await this.ledger.database.transaction((tx) =>
      this.ledger.adjust(tx, clientId, input)
    )
    await this.audit.record("client.credit_adjusted", {
      resourceType: "client",
      resourceId: clientId,
      metadata: { currency: input.currency, amount: input.amount },
    })
    return this.get(clientId)
  }

  /** "Request top-up": a draft retainer invoice with one line. */
  createRetainerInvoice(
    clientId: string,
    input: CreateRetainerInvoiceInput
  ): Promise<Invoice> {
    return this.invoices.create(
      {
        clientId,
        currency: input.currency,
        title: input.title ?? "Retainer",
        lines: [
          {
            description: input.description ?? "Retainer top-up",
            quantity: 1,
            unitPrice: input.amount,
            taxRateBps: 0,
          },
        ],
      },
      { kind: "retainer" }
    )
  }

  async apply(invoiceId: string, amount: number): Promise<Invoice> {
    await this.ledger.database.transaction((tx) =>
      this.ledger.apply(tx, invoiceId, amount)
    )
    await this.audit.record("invoice.credit_applied", {
      resourceType: "invoice",
      resourceId: invoiceId,
      metadata: { amount },
    })
    const invoice = await this.invoices.get(invoiceId)
    if (invoice.amountDue <= 0)
      await this.webhooks.emit("invoice.paid", invoice)
    return invoice
  }

  async release(invoiceId: string): Promise<Invoice> {
    const amount = await this.ledger.database.transaction((tx) =>
      this.ledger.release(tx, invoiceId)
    )
    await this.audit.record("invoice.credit_released", {
      resourceType: "invoice",
      resourceId: invoiceId,
      metadata: { amount },
    })
    return this.invoices.get(invoiceId)
  }
}
