import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Put,
  Query,
} from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import { Throttle } from "@nestjs/throttler"
import {
  emailPreferencesSchema,
  unsubscribeQuerySchema,
  unsubscribeResultSchema,
} from "@workspace/contracts"
import {
  AllowAnonymous,
  Session,
  type UserSession,
} from "@thallesp/nestjs-better-auth"
import { createZodDto, ZodResponse } from "nestjs-zod"

import { SessionOnly } from "../../common/decorators/require-permission.decorator.js"
import { EmailPreferencesService } from "./email-preferences.service.js"

class EmailPreferencesDto extends createZodDto(emailPreferencesSchema) {}
class UnsubscribeQueryDto extends createZodDto(unsubscribeQuerySchema) {}
class UnsubscribeResultDto extends createZodDto(unsubscribeResultSchema) {}

/** Your own email choices (signed in, no workspace needed). */
@ApiTags("me")
@SessionOnly()
@Controller({ path: "me/email-preferences", version: "1" })
export class EmailPreferencesController {
  constructor(private readonly prefs: EmailPreferencesService) {}

  @Get()
  @ZodResponse({ status: 200, type: EmailPreferencesDto })
  get(@Session() s: UserSession) {
    return this.prefs.get(s.user.id)
  }

  @Put()
  @ZodResponse({ status: 200, type: EmailPreferencesDto })
  set(@Session() s: UserSession, @Body() body: EmailPreferencesDto) {
    return this.prefs.set(s.user.id, body)
  }
}

/**
 * Unsubscribe links in product news. GET says who the link is for (the
 * web page shows it); POST unsubscribes. Mail apps POST here directly
 * (RFC 8058 one-click, form-encoded body).
 */
@ApiTags("public")
@AllowAnonymous()
@Controller({ path: "public/email/unsubscribe", version: "1" })
@Throttle({ default: { limit: 20, ttl: 60_000 } })
export class PublicUnsubscribeController {
  constructor(private readonly prefs: EmailPreferencesService) {}

  @Get()
  @ZodResponse({ status: 200, type: UnsubscribeResultDto })
  lookup(@Query() q: UnsubscribeQueryDto) {
    return this.prefs.lookup(q.token)
  }

  @Post()
  @HttpCode(200)
  @ZodResponse({ status: 200, type: UnsubscribeResultDto })
  unsubscribe(@Query() q: UnsubscribeQueryDto) {
    return this.prefs.unsubscribe(q.token)
  }
}
