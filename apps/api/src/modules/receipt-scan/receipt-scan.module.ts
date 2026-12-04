import { Module } from "@nestjs/common"

import { ENV, type Env } from "../../core/config/env.js"
import { IamModule } from "../../iam/iam.module.js"
import { CashbookModule } from "../cashbook/cashbook.module.js"
import { FilesModule } from "../files/files.module.js"
import { WorkspaceProfileModule } from "../workspace/workspace-profile.module.js"
import { AnthropicReceiptScanner } from "./anthropic-receipt-scanner.js"
import { ReceiptScanController } from "./receipt-scan.controller.js"
import { ReceiptScanService } from "./receipt-scan.service.js"
import {
  FakeReceiptScanner,
  OffReceiptScanner,
  RECEIPT_SCANNER,
} from "./receipt-scanner.js"

/** Receipt scanning with AI (ADR-0028). RECEIPT_SCANNER picks the provider. */
@Module({
  imports: [IamModule, FilesModule, WorkspaceProfileModule, CashbookModule],
  controllers: [ReceiptScanController],
  providers: [
    ReceiptScanService,
    {
      provide: RECEIPT_SCANNER,
      inject: [ENV],
      useFactory: (env: Env) => {
        if (env.RECEIPT_SCANNER === "fake") return new FakeReceiptScanner()
        if (env.RECEIPT_SCANNER === "anthropic") {
          if (!env.ANTHROPIC_API_KEY)
            throw new Error(
              "RECEIPT_SCANNER=anthropic needs ANTHROPIC_API_KEY to be set"
            )
          return new AnthropicReceiptScanner(
            env.ANTHROPIC_API_KEY,
            env.RECEIPT_SCAN_MODEL
          )
        }
        return new OffReceiptScanner()
      },
    },
  ],
})
export class ReceiptScanModule {}
