import { Module } from "@nestjs/common"

import { IamModule } from "../../iam/iam.module.js"
import { ClientsModule } from "../clients/clients.module.js"
import { InvoicesModule } from "../invoices/invoices.module.js"
import { MailModule } from "../../mail/mail.module.js"
import { ProjectsModule } from "../projects/projects.module.js"
import { RatesModule } from "../rates/rates.module.js"
import { WebhooksModule } from "../webhooks/webhooks.module.js"
import { EventsModule } from "../events/events.module.js"
import { RealtimeModule } from "../realtime/realtime.module.js"
import { WorkspaceProfileModule } from "../workspace/workspace-profile.module.js"
import { BudgetsService } from "./budgets.service.js"
import { ClockifyImportService } from "./clockify-import.service.js"
import { ProjectUsageService } from "./project-usage.service.js"
import { TimeReportsController } from "./time-reports.controller.js"
import { TimeReportsService } from "./time-reports.service.js"
import { TimeController } from "./time.controller.js"
import { TimeRepository } from "./time.repository.js"
import { TimeFavoritesController } from "./time-favorites.controller.js"
import { TimeFavoritesService } from "./time-favorites.service.js"
import { TimeService } from "./time.service.js"
import {
  PublicTimeSharesController,
  TimeSharesController,
} from "./time-shares.controller.js"
import { TimeSharesRepository } from "./time-shares.repository.js"
import { TimeSharesService } from "./time-shares.service.js"
import { TimesheetApprovalsController } from "./timesheet-approvals.controller.js"
import { TimesheetApprovalsService } from "./timesheet-approvals.service.js"

@Module({
  imports: [
    IamModule,
    ClientsModule,
    InvoicesModule,
    ProjectsModule,
    RatesModule,
    MailModule,
    WorkspaceProfileModule,
    WebhooksModule,
    EventsModule,
    RealtimeModule,
  ],
  controllers: [
    TimeController,
    TimeReportsController,
    TimesheetApprovalsController,
    TimeFavoritesController,
    TimeSharesController,
    PublicTimeSharesController,
  ],
  providers: [
    TimeRepository,
    TimeService,
    TimeReportsService,
    ClockifyImportService,
    ProjectUsageService,
    BudgetsService,
    TimesheetApprovalsService,
    TimeFavoritesService,
    TimeSharesRepository,
    TimeSharesService,
  ],
  exports: [BudgetsService, TimeSharesService],
})
export class TimeModule {}
