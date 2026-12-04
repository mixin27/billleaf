import { Module } from "@nestjs/common"

import { ClientCreditLedger } from "./client-credit-ledger.js"

/** The ledger alone, so Invoices and Payments can use it without a cycle. */
@Module({ providers: [ClientCreditLedger], exports: [ClientCreditLedger] })
export class ClientCreditLedgerModule {}
