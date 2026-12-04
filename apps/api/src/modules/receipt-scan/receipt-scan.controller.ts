import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from "@nestjs/common"
import { ApiConsumes, ApiTags } from "@nestjs/swagger"
import { Throttle } from "@nestjs/throttler"
import {
  RECEIPT_SCAN_MAX_BYTES,
  receiptScanSchema,
  receiptScanStatusSchema,
} from "@workspace/contracts"
import type { FastifyRequest } from "fastify"
import { createZodDto, ZodResponse } from "nestjs-zod"

import {
  RequirePermission,
  RequireWorkspace,
} from "../../common/decorators/require-permission.decorator.js"
import { readMultipart } from "../../common/http/multipart.js"
import { RequireFeature } from "../../platform/require-feature.js"
import { ReceiptScanService } from "./receipt-scan.service.js"

class ReceiptScanDto extends createZodDto(receiptScanSchema) {}
class ReceiptScanStatusDto extends createZodDto(receiptScanStatusSchema) {}

const uuid = new ParseUUIDPipe()
/** AI calls cost money: 10 a minute per person is plenty for real use. */
const SCAN_THROTTLE = { default: { limit: 10, ttl: 60_000 } }

async function readReceipt(req: FastifyRequest) {
  const { file } = await readMultipart(req, {
    maxBytes: RECEIPT_SCAN_MAX_BYTES,
  })
  if (!file)
    throw new BadRequestException({
      message: "Attach a photo or PDF of the receipt",
      code: "file_required",
    })
  return file
}

/** Receipt scanning with AI (ADR-0028). */
@ApiTags("Receipt scanning")
@Controller({ version: "1" })
export class ReceiptScanController {
  constructor(private readonly scans: ReceiptScanService) {}

  /** Whether "Scan receipt" is offered, and this month's scans left. */
  @Get("receipt-scan")
  @RequireWorkspace()
  @ZodResponse({ status: 200, type: ReceiptScanStatusDto })
  status() {
    return this.scans.status()
  }

  /**
   * multipart/form-data `file`: JPEG, PNG or PDF, ≤ 5 MB. Saves the file
   * and returns suggested expense fields; send `fileId` back as
   * `receiptFileId` when creating the expense.
   */
  @Post("expenses/receipt-scan")
  @RequirePermission("expense.create")
  @RequireFeature("receiptScanning")
  @Throttle(SCAN_THROTTLE)
  @ApiConsumes("multipart/form-data")
  @ZodResponse({ status: 201, type: ReceiptScanDto })
  async forExpense(@Req() req: FastifyRequest) {
    return this.scans.forExpense(await readReceipt(req))
  }

  /**
   * multipart/form-data `file`: JPEG, PNG or PDF, ≤ 5 MB. Saves the file
   * and returns suggested entry fields; send `fileId` back in
   * `attachmentFileIds` when creating the entry. Operators and up.
   */
  @Post("cashbooks/:bookId/receipt-scan")
  @RequireWorkspace()
  @RequireFeature("receiptScanning")
  @Throttle(SCAN_THROTTLE)
  @ApiConsumes("multipart/form-data")
  @ZodResponse({ status: 201, type: ReceiptScanDto })
  async forCashbook(
    @Param("bookId", uuid) bookId: string,
    @Req() req: FastifyRequest
  ) {
    return this.scans.forCashbook(bookId, await readReceipt(req))
  }
}
