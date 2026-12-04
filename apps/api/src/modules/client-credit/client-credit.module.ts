import { Module } from "@nestjs/common"

import { IamModule } from "../../iam/iam.module.js"
import { ClientsModule } from "../clients/clients.module.js"
import { InvoicesModule } from "../invoices/invoices.module.js"
import { WebhooksModule } from "../webhooks/webhooks.module.js"
import { ClientCreditController } from "./client-credit.controller.js"
import { ClientCreditLedgerModule } from "./client-credit-ledger.module.js"
import { ClientCreditService } from "./client-credit.service.js"

@Module({
  imports: [
    IamModule,
    ClientsModule,
    InvoicesModule,
    WebhooksModule,
    ClientCreditLedgerModule,
  ],
  controllers: [ClientCreditController],
  providers: [ClientCreditService],
})
export class ClientCreditModule {}
