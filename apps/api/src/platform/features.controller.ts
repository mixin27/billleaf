import {
  Body,
  Controller,
  Get,
  Param,
  ParseEnumPipe,
  Put,
  Query,
  UseGuards,
} from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import { Throttle } from "@nestjs/throttler"
import {
  adminFeatureListSchema,
  adminFeatureSchema,
  featureCheckQuerySchema,
  featureCheckSchema,
  FLAG_KEYS,
  type FlagKey,
  saveFlagRuleSchema,
} from "@workspace/contracts"
import { createZodDto, ZodResponse } from "nestjs-zod"

import { PlatformAdminGuard } from "../admin/platform-admin.guard.js"
import { SessionOnly } from "../common/decorators/require-permission.decorator.js"
import { FeatureFlagsService } from "./feature-flags.service.js"

class AdminFeatureDto extends createZodDto(adminFeatureSchema) {}
class AdminFeatureListDto extends createZodDto(adminFeatureListSchema) {}
class SaveFlagRuleDto extends createZodDto(saveFlagRuleSchema) {}
class FeatureCheckDto extends createZodDto(featureCheckSchema) {}
class FeatureCheckQueryDto extends createZodDto(featureCheckQuerySchema) {}

const flagKey = new ParseEnumPipe(
  Object.fromEntries(FLAG_KEYS.map((k) => [k, k]))
)

/** Feature flags (ADR-0030): stage, allow and deny lists, per flag. */
@ApiTags("admin")
@SessionOnly()
@Controller({ path: "admin/features", version: "1" })
@UseGuards(PlatformAdminGuard)
@Throttle({ default: { limit: 120, ttl: 60_000 } })
export class FeaturesController {
  constructor(private readonly flags: FeatureFlagsService) {}

  @Get()
  @ZodResponse({ status: 200, type: AdminFeatureListDto })
  async list() {
    return { items: await this.flags.list() }
  }

  @Put(":key")
  @ZodResponse({ status: 200, type: AdminFeatureDto })
  save(@Param("key", flagKey) key: FlagKey, @Body() body: SaveFlagRuleDto) {
    return this.flags.save(key, body as never)
  }

  /** How the flag comes out for a member of one workspace, and why. */
  @Get(":key/check")
  @ZodResponse({ status: 200, type: FeatureCheckDto })
  check(
    @Param("key", flagKey) key: FlagKey,
    @Query() query: FeatureCheckQueryDto
  ) {
    return this.flags.check(key, query.workspace)
  }
}
