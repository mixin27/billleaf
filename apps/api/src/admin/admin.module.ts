import { Module } from "@nestjs/common"

import { BillingModule } from "../billing/billing.module.js"
import { IamModule } from "../iam/iam.module.js"
import { MailModule } from "../mail/mail.module.js"
import { AdminAccessModule } from "./admin-access.module.js"
import { AdminBillingController } from "./admin-billing.controller.js"
import { AdminController } from "./admin.controller.js"
import { AdminService } from "./admin.service.js"
import { BroadcastsController } from "./broadcasts/broadcasts.controller.js"
import { BroadcastsService } from "./broadcasts/broadcasts.service.js"
import {
  EmailPreferencesController,
  PublicUnsubscribeController,
} from "./broadcasts/email-preferences.controller.js"
import { EmailPreferencesService } from "./broadcasts/email-preferences.service.js"
import { MaintenanceService } from "./notices/maintenance.service.js"
import {
  MaintenanceController,
  NoticesController,
  PublicStatusController,
} from "./notices/notices.controller.js"
import { NoticesService } from "./notices/notices.service.js"

/** Platform admin portal API (/v1/admin). */
@Module({
  imports: [AdminAccessModule, IamModule, BillingModule, MailModule],
  controllers: [
    AdminController,
    AdminBillingController,
    BroadcastsController,
    EmailPreferencesController,
    PublicUnsubscribeController,
    NoticesController,
    MaintenanceController,
    PublicStatusController,
  ],
  providers: [
    AdminService,
    BroadcastsService,
    EmailPreferencesService,
    NoticesService,
    MaintenanceService,
  ],
  exports: [MaintenanceService],
})
export class AdminModule {}
