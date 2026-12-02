import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import { Throttle } from "@nestjs/throttler"
import { AllowAnonymous } from "@thallesp/nestjs-better-auth"
import {
  createTimeShareSchema,
  sharedTimeReportQuerySchema,
  sharedTimeReportSchema,
  timeShareListSchema,
  timeShareSchema,
  updateTimeShareSchema,
} from "@workspace/contracts"
import type { FastifyReply } from "fastify"
import { createZodDto, ZodResponse } from "nestjs-zod"

import { RequirePermission } from "../../common/decorators/require-permission.decorator.js"
import { TimeSharesService } from "./time-shares.service.js"

const uuid = new ParseUUIDPipe()

class CreateTimeShareDto extends createZodDto(createTimeShareSchema) {}
class UpdateTimeShareDto extends createZodDto(updateTimeShareSchema) {}
class TimeShareDto extends createZodDto(timeShareSchema) {}
class TimeShareListDto extends createZodDto(timeShareListSchema) {}
class SharedTimeReportDto extends createZodDto(sharedTimeReportSchema) {}
class SharedTimeReportQueryDto extends createZodDto(
  sharedTimeReportQuerySchema
) {}

/** Time reports shared by link: create, change, revoke (ADR-0026). */
@ApiTags("time")
@Controller({ path: "time-shares", version: "1" })
export class TimeSharesController {
  constructor(private readonly shares: TimeSharesService) {}

  @Get()
  @RequirePermission("time.share")
  @ZodResponse({ status: 200, type: TimeShareListDto })
  list() {
    return this.shares.list()
  }

  @Post()
  @RequirePermission("time.share")
  @ZodResponse({ status: 201, type: TimeShareDto })
  create(@Body() body: CreateTimeShareDto) {
    return this.shares.create(body)
  }

  @Patch(":id")
  @RequirePermission("time.share")
  @ZodResponse({ status: 200, type: TimeShareDto })
  update(@Param("id", uuid) id: string, @Body() body: UpdateTimeShareDto) {
    return this.shares.update(id, body)
  }

  /** The link stops working at once. */
  @Post(":id/revoke")
  @HttpCode(200)
  @RequirePermission("time.share")
  @ZodResponse({ status: 200, type: TimeShareDto })
  revoke(@Param("id", uuid) id: string) {
    return this.shares.revoke(id)
  }

  @Delete(":id")
  @HttpCode(204)
  @RequirePermission("time.share")
  remove(@Param("id", uuid) id: string) {
    return this.shares.remove(id)
  }
}

/** A shared time report, for anyone with its link. */
@ApiTags("public")
@Controller({ path: "public/time-shares", version: "1" })
@AllowAnonymous()
@Throttle({ default: { limit: 60, ttl: 60_000 } })
export class PublicTimeSharesController {
  constructor(private readonly shares: TimeSharesService) {}

  @Get(":token")
  @Header("cache-control", "private, no-store")
  @ZodResponse({ status: 200, type: SharedTimeReportDto })
  report(@Param("token") token: string, @Query() q: SharedTimeReportQueryDto) {
    return this.shares.publicReport(token, q.page)
  }

  @Get(":token/csv")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async csv(@Param("token") token: string, @Res() reply: FastifyReply) {
    const { filename, content } = await this.shares.publicCsv(token)
    void reply
      .header("content-type", "text/csv; charset=utf-8")
      .header("content-disposition", `attachment; filename="${filename}"`)
      .header("cache-control", "private, no-store")
      .send(content)
  }
}
