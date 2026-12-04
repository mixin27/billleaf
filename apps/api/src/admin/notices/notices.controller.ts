import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import { Throttle } from "@nestjs/throttler"
import {
  maintenanceSchema,
  noticeListSchema,
  noticeSchema,
  publicStatusSchema,
  saveNoticeSchema,
  setMaintenanceSchema,
} from "@workspace/contracts"
import { AllowAnonymous } from "@thallesp/nestjs-better-auth"
import { createZodDto, ZodResponse } from "nestjs-zod"

import { SessionOnly } from "../../common/decorators/require-permission.decorator.js"
import { PlatformAdminGuard } from "../platform-admin.guard.js"
import { MaintenanceService } from "./maintenance.service.js"
import { NoticesService } from "./notices.service.js"

class NoticeDto extends createZodDto(noticeSchema) {}
class NoticeListDto extends createZodDto(noticeListSchema) {}
class SaveNoticeDto extends createZodDto(saveNoticeSchema) {}
class MaintenanceDto extends createZodDto(maintenanceSchema) {}
class SetMaintenanceDto extends createZodDto(setMaintenanceSchema) {}
class PublicStatusDto extends createZodDto(publicStatusSchema) {}

const uuid = new ParseUUIDPipe()

/** Site-wide banners (maintenance, incidents, news). */
@ApiTags("admin")
@SessionOnly()
@Controller({ path: "admin/notices", version: "1" })
@UseGuards(PlatformAdminGuard)
@Throttle({ default: { limit: 120, ttl: 60_000 } })
export class NoticesController {
  constructor(private readonly notices: NoticesService) {}

  @Get()
  @ZodResponse({ status: 200, type: NoticeListDto })
  list() {
    return this.notices.list()
  }

  @Post()
  @ZodResponse({ status: 201, type: NoticeDto })
  create(@Body() body: SaveNoticeDto) {
    return this.notices.create(body as never)
  }

  @Get(":id")
  @ZodResponse({ status: 200, type: NoticeDto })
  get(@Param("id", uuid) id: string) {
    return this.notices.get(id)
  }

  @Put(":id")
  @ZodResponse({ status: 200, type: NoticeDto })
  update(@Param("id", uuid) id: string, @Body() body: SaveNoticeDto) {
    return this.notices.update(id, body as never)
  }

  /** Take the banner down now. */
  @Post(":id/end")
  @HttpCode(200)
  @ZodResponse({ status: 200, type: NoticeDto })
  end(@Param("id", uuid) id: string) {
    return this.notices.end(id)
  }

  @Delete(":id")
  @HttpCode(204)
  remove(@Param("id", uuid) id: string) {
    return this.notices.remove(id)
  }
}

/** Maintenance mode: the API answers 503 to everyone but platform admins. */
@ApiTags("admin")
@SessionOnly()
@Controller({ path: "admin/maintenance", version: "1" })
@UseGuards(PlatformAdminGuard)
export class MaintenanceController {
  constructor(private readonly maintenance: MaintenanceService) {}

  @Get()
  @ZodResponse({ status: 200, type: MaintenanceDto })
  get() {
    return this.maintenance.get()
  }

  @Put()
  @ZodResponse({ status: 200, type: MaintenanceDto })
  set(@Body() body: SetMaintenanceDto) {
    return this.maintenance.set(body)
  }
}

/**
 * What every app polls: current notices and maintenance mode. Answers
 * during maintenance too.
 */
@ApiTags("public")
@AllowAnonymous()
@Throttle({ default: { limit: 120, ttl: 60_000 } })
@Controller({ path: "public/status", version: "1" })
export class PublicStatusController {
  constructor(private readonly notices: NoticesService) {}

  @Get()
  @Header("cache-control", "public, max-age=15")
  @ZodResponse({ status: 200, type: PublicStatusDto })
  status() {
    return this.notices.status()
  }
}
