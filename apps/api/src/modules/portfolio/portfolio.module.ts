import { Module } from "@nestjs/common"

import { BillingModule } from "../../billing/billing.module.js"
import { IamModule } from "../../iam/iam.module.js"
import { MailModule } from "../../mail/mail.module.js"
import { ClientsModule } from "../clients/clients.module.js"
import { NotificationsModule } from "../notifications/notifications.module.js"
import { WorkspaceProfileModule } from "../workspace/workspace-profile.module.js"
import { PortfolioController } from "./portfolio.controller.js"
import { PortfolioRepository } from "./portfolio.repository.js"
import { PortfolioService } from "./portfolio.service.js"
import { PortfolioAnalyticsRepository } from "./portfolio-analytics.repository.js"
import { PortfolioAnalyticsService } from "./portfolio-analytics.service.js"
import { PortfolioFeedbackRepository } from "./portfolio-feedback.repository.js"
import { PortfolioFeedbackService } from "./portfolio-feedback.service.js"
import { PublicPortfolioController } from "./public-portfolio.controller.js"

@Module({
  imports: [
    IamModule,
    BillingModule,
    WorkspaceProfileModule,
    MailModule,
    ClientsModule,
    NotificationsModule,
  ],
  controllers: [PortfolioController, PublicPortfolioController],
  providers: [
    PortfolioRepository,
    PortfolioService,
    PortfolioFeedbackRepository,
    PortfolioFeedbackService,
    PortfolioAnalyticsRepository,
    PortfolioAnalyticsService,
  ],
  exports: [
    PortfolioService,
    PortfolioRepository,
    PortfolioFeedbackService,
    PortfolioAnalyticsRepository,
  ],
})
export class PortfolioModule {}
