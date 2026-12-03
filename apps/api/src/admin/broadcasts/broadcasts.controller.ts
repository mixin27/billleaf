import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import { Throttle } from "@nestjs/throttler"
import {
  broadcastAudienceCountQuerySchema,
  broadcastAudienceCountSchema,
  broadcastListSchema,
  broadcastPreviewSchema,
  broadcastRecipientListSchema,
  broadcastRecipientsQuerySchema,
  broadcastSchema,
  saveBroadcastSchema,
  sendBroadcastSchema,
} from "@workspace/contracts"
import { createZodDto, ZodResponse } from "nestjs-zod"

import { SessionOnly } from "../../common/decorators/require-permission.decorator.js"
import { PlatformAdminGuard } from "../platform-admin.guard.js"
import { BroadcastsService } from "./broadcasts.service.js"

class BroadcastDto extends createZodDto(broadcastSchema) {}
class BroadcastListDto extends createZodDto(broadcastListSchema) {}
class SaveBroadcastDto extends createZodDto(saveBroadcastSchema) {}
class SendBroadcastDto extends createZodDto(sendBroadcastSchema) {}
class AudienceCountQueryDto extends createZodDto(
  broadcastAudienceCountQuerySchema
) {}
class AudienceCountDto extends createZodDto(broadcastAudienceCountSchema) {}
class BroadcastPreviewDto extends createZodDto(broadcastPreviewSchema) {}
class RecipientsQueryDto extends createZodDto(broadcastRecipientsQuerySchema) {}
class RecipientListDto extends createZodDto(broadcastRecipientListSchema) {}

const uuid = new ParseUUIDPipe()

/** Emails to users from the admin portal (announcements, product news). */
@ApiTags("admin")
@SessionOnly()
@Controller({ path: "admin/broadcasts", version: "1" })
@UseGuards(PlatformAdminGuard)
@Throttle({ default: { limit: 120, ttl: 60_000 } })
export class BroadcastsController {
  constructor(private readonly broadcasts: BroadcastsService) {}

  @Get()
  @ZodResponse({ status: 200, type: BroadcastListDto })
  list() {
    return this.broadcasts.list()
  }

  @Post()
  @ZodResponse({ status: 201, type: BroadcastDto })
  create(@Body() body: SaveBroadcastDto) {
    return this.broadcasts.create(body as never)
  }

  /** How many users an audience reaches now. */
  @Post("audience")
  @HttpCode(200)
  @ZodResponse({ status: 200, type: AudienceCountDto })
  audience(@Body() body: AudienceCountQueryDto) {
    return this.broadcasts.audienceCount(body as never)
  }

  /** The email as recipients will see it. */
  @Post("preview")
  @HttpCode(200)
  @ZodResponse({ status: 200, type: BroadcastPreviewDto })
  preview(@Body() body: SaveBroadcastDto) {
    return this.broadcasts.preview(body as never)
  }

  @Get(":id")
  @ZodResponse({ status: 200, type: BroadcastDto })
  get(@Param("id", uuid) id: string) {
    return this.broadcasts.get(id)
  }

  @Put(":id")
  @ZodResponse({ status: 200, type: BroadcastDto })
  update(@Param("id", uuid) id: string, @Body() body: SaveBroadcastDto) {
    return this.broadcasts.update(id, body as never)
  }

  @Delete(":id")
  @HttpCode(204)
  remove(@Param("id", uuid) id: string) {
    return this.broadcasts.remove(id)
  }

  /** Sends the saved email to you, marked [Test]. */
  @Post(":id/test")
  @HttpCode(204)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  test(@Param("id", uuid) id: string) {
    return this.broadcasts.test(id)
  }

  /** Sends now, or at `scheduledAt`. */
  @Post(":id/send")
  @HttpCode(200)
  @ZodResponse({ status: 200, type: BroadcastDto })
  send(@Param("id", uuid) id: string, @Body() body: SendBroadcastDto) {
    return this.broadcasts.send(id, body as never)
  }

  @Post(":id/cancel")
  @HttpCode(200)
  @ZodResponse({ status: 200, type: BroadcastDto })
  cancel(@Param("id", uuid) id: string) {
    return this.broadcasts.cancel(id)
  }

  @Post(":id/retry-failed")
  @HttpCode(200)
  @ZodResponse({ status: 200, type: BroadcastDto })
  retryFailed(@Param("id", uuid) id: string) {
    return this.broadcasts.retryFailed(id)
  }

  @Get(":id/recipients")
  @ZodResponse({ status: 200, type: RecipientListDto })
  recipients(@Param("id", uuid) id: string, @Query() q: RecipientsQueryDto) {
    return this.broadcasts.recipients(id, q as never)
  }
}
