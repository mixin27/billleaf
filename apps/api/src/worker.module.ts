import { Module } from "@nestjs/common"

import { BillingModule } from "./billing/billing.module.js"
import { PlatformModule } from "./platform/platform.module.js"
import { CoreModule } from "./core/core.module.js"
import { BillingProcessor } from "./jobs/billing.processor.js"
import { EmailProcessor } from "./jobs/email.processor.js"
import { RecurringProcessor } from "./jobs/recurring.processor.js"
import { WorkerHeartbeat } from "./jobs/worker-heartbeat.js"
import { ExportProcessor } from "./jobs/export.processor.js"
import { DataExportModule } from "./modules/data-export/data-export.module.js"
import { InvoicesModule } from "./modules/invoices/invoices.module.js"
import { RecurringModule } from "./modules/recurring/recurring.module.js"
import { TimeModule } from "./modules/time/time.module.js"
import { WebhooksModule } from "./modules/webhooks/webhooks.module.js"
import { WebhookProcessor } from "./jobs/webhook.processor.js"
import { PushProcessor } from "./jobs/push.processor.js"
import { NotificationsModule } from "./modules/notifications/notifications.module.js"
import { PortfolioModule } from "./modules/portfolio/portfolio.module.js"
import { RealtimeModule } from "./modules/realtime/realtime.module.js"
import { PortfolioProcessor } from "./jobs/portfolio.processor.js"
import { BroadcastProcessor } from "./jobs/broadcast.processor.js"
import { FilesProcessor } from "./jobs/files.processor.js"
import { FilesModule } from "./modules/files/files.module.js"

/** Background worker: same codebase, no HTTP. Register queue processors here. */
@Module({
  imports: [
    CoreModule,
    BillingModule,
    PlatformModule,
    RecurringModule,
    InvoicesModule,
    DataExportModule,
    TimeModule,
    WebhooksModule,
    NotificationsModule,
    RealtimeModule,
    PortfolioModule,
    FilesModule,
  ],
  providers: [
    EmailProcessor,
    RecurringProcessor,
    BillingProcessor,
    ExportProcessor,
    WebhookProcessor,
    PushProcessor,
    PortfolioProcessor,
    BroadcastProcessor,
    FilesProcessor,
    WorkerHeartbeat,
  ],
})
export class WorkerModule {}
