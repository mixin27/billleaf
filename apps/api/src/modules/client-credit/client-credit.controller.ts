import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import {
  applyCreditSchema,
  clientCreditSchema,
  createRetainerInvoiceSchema,
  creditAdjustmentSchema,
} from "@workspace/contracts"
import { createZodDto, ZodResponse } from "nestjs-zod"

import { RequirePermission } from "../../common/decorators/require-permission.decorator.js"
import { InvoiceDto } from "../invoices/invoices.controller.js"
import { ClientCreditService } from "./client-credit.service.js"

class ClientCreditDto extends createZodDto(clientCreditSchema) {}
class ApplyCreditDto extends createZodDto(applyCreditSchema) {}
class CreditAdjustmentDto extends createZodDto(creditAdjustmentSchema) {}
class CreateRetainerInvoiceDto extends createZodDto(
  createRetainerInvoiceSchema
) {}

const uuid = new ParseUUIDPipe()

@ApiTags("client credit")
@Controller({ version: "1" })
export class ClientCreditController {
  constructor(private readonly credit: ClientCreditService) {}

  @Get("clients/:id/credit")
  @RequirePermission("payment.read")
  @ZodResponse({ status: 200, type: ClientCreditDto })
  get(@Param("id", uuid) id: string) {
    return this.credit.get(id)
  }

  @Post("clients/:id/credit/adjustments")
  @RequirePermission("payment.record")
  @ZodResponse({ status: 201, type: ClientCreditDto })
  adjust(@Param("id", uuid) id: string, @Body() body: CreditAdjustmentDto) {
    return this.credit.adjust(id, body)
  }

  @Post("clients/:id/retainer-invoices")
  @RequirePermission("invoice.create")
  @ZodResponse({ status: 201, type: InvoiceDto })
  retainer(
    @Param("id", uuid) id: string,
    @Body() body: CreateRetainerInvoiceDto
  ) {
    return this.credit.createRetainerInvoice(id, body)
  }

  @Post("invoices/:id/apply-credit")
  @HttpCode(200)
  @RequirePermission("payment.record")
  @ZodResponse({ status: 200, type: InvoiceDto })
  apply(@Param("id", uuid) id: string, @Body() body: ApplyCreditDto) {
    return this.credit.apply(id, body.amount)
  }

  @Delete("invoices/:id/credit")
  @RequirePermission("payment.record")
  @ZodResponse({ status: 200, type: InvoiceDto })
  release(@Param("id", uuid) id: string) {
    return this.credit.release(id)
  }
}
