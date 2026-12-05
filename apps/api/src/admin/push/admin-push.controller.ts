import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import { Throttle } from "@nestjs/throttler"
import {
  adminPushDeliveryListSchema,
  adminPushDeliveryQuerySchema,
  adminPushDeviceListSchema,
  adminPushHealthQuerySchema,
  adminPushHealthSchema,
  adminPushTestResultSchema,
  adminReasonSchema,
} from "@workspace/contracts"
import { createZodDto, ZodResponse } from "nestjs-zod"

import { SessionOnly } from "../../common/decorators/require-permission.decorator.js"
import { PlatformAdminGuard } from "../platform-admin.guard.js"
import { AdminPushService } from "./admin-push.service.js"

class HealthQueryDto extends createZodDto(adminPushHealthQuerySchema) {}
class HealthDto extends createZodDto(adminPushHealthSchema) {}
class DeliveryQueryDto extends createZodDto(adminPushDeliveryQuerySchema) {}
class DeliveryListDto extends createZodDto(adminPushDeliveryListSchema) {}
class DeviceListDto extends createZodDto(adminPushDeviceListSchema) {}
class TestResultDto extends createZodDto(adminPushTestResultSchema) {}
class ReasonDto extends createZodDto(adminReasonSchema) {}

const uuid = new ParseUUIDPipe()

/** Push notifications: delivery health, the log, devices (ADR-0031). */
@ApiTags("admin")
@SessionOnly()
@Controller({ path: "admin", version: "1" })
@UseGuards(PlatformAdminGuard)
@Throttle({ default: { limit: 120, ttl: 60_000 } })
export class AdminPushController {
  constructor(private readonly push: AdminPushService) {}

  @Get("push/health")
  @ZodResponse({ status: 200, type: HealthDto })
  health(@Query() q: HealthQueryDto) {
    return this.push.health(q as never)
  }

  @Get("push/deliveries")
  @ZodResponse({ status: 200, type: DeliveryListDto })
  deliveries(@Query() q: DeliveryQueryDto) {
    return this.push.deliveries(q as never)
  }

  @Get("users/:id/devices")
  @ZodResponse({ status: 200, type: DeviceListDto })
  devices(@Param("id", uuid) id: string) {
    return this.push.devices(id)
  }

  /** Sends a test push to one phone now. */
  @Post("push/devices/:id/test")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ZodResponse({ status: 200, type: TestResultDto })
  test(@Param("id", uuid) id: string) {
    return this.push.sendTest(id)
  }

  @Delete("push/devices/:id")
  @HttpCode(204)
  remove(@Param("id", uuid) id: string, @Body() body: ReasonDto) {
    return this.push.remove(id, body.reason)
  }
}
