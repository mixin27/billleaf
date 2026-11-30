import { Module } from "@nestjs/common"

import { BillingModule } from "../../billing/billing.module.js"
import { IamModule } from "../../iam/iam.module.js"
import { WorkspaceProfileModule } from "../workspace/workspace-profile.module.js"
import { PortfolioController } from "./portfolio.controller.js"
import { PortfolioRepository } from "./portfolio.repository.js"
import { PortfolioService } from "./portfolio.service.js"
import { PublicPortfolioController } from "./public-portfolio.controller.js"

@Module({
  imports: [IamModule, BillingModule, WorkspaceProfileModule],
  controllers: [PortfolioController, PublicPortfolioController],
  providers: [PortfolioRepository, PortfolioService],
  exports: [PortfolioService, PortfolioRepository],
})
export class PortfolioModule {}
