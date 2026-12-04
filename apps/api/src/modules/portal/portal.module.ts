import { ClientCreditLedgerModule } from "../client-credit/client-credit-ledger.module.js"
import { Module } from "@nestjs/common"

import { BillingModule } from "../../billing/billing.module.js"
import { MailModule } from "../../mail/mail.module.js"
import { ContractsModule } from "../contracts/contracts.module.js"
import { InvoicesModule } from "../invoices/invoices.module.js"
import { PaymentAccountsModule } from "../payment-accounts/payment-accounts.module.js"
import { PaymentsModule } from "../payments/payments.module.js"
import { PortfolioModule } from "../portfolio/portfolio.module.js"
import { QuotesModule } from "../quotes/quotes.module.js"
import { TimeModule } from "../time/time.module.js"
import { WorkspaceProfileModule } from "../workspace/workspace-profile.module.js"
import { PortalController } from "./portal.controller.js"
import { PortalGuard } from "./portal.guard.js"
import { PortalRepository } from "./portal.repository.js"
import { PortalService } from "./portal.service.js"

@Module({
  imports: [
    BillingModule,
    MailModule,
    QuotesModule,
    InvoicesModule,
    ContractsModule,
    PaymentsModule,
    PaymentAccountsModule,
    WorkspaceProfileModule,
    PortfolioModule,
    TimeModule,
    ClientCreditLedgerModule,
  ],
  controllers: [PortalController],
  providers: [PortalRepository, PortalService, PortalGuard],
})
export class PortalModule {}
