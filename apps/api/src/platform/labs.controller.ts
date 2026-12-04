import {
  Body,
  Controller,
  Get,
  Param,
  ParseEnumPipe,
  Put,
} from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import {
  FLAG_KEYS,
  type FlagKey,
  labsListSchema,
  setLabsFeatureSchema,
} from "@workspace/contracts"
import { createZodDto, ZodResponse } from "nestjs-zod"

import { RequirePermission } from "../common/decorators/require-permission.decorator.js"
import { FeatureFlagsService } from "./feature-flags.service.js"

class LabsListDto extends createZodDto(labsListSchema) {}
class SetLabsFeatureDto extends createZodDto(setLabsFeatureSchema) {}

const flagKey = new ParseEnumPipe(
  Object.fromEntries(FLAG_KEYS.map((k) => [k, k]))
)

/** Settings → Labs: betas a workspace may turn on itself (ADR-0030). */
@ApiTags("labs")
@Controller({ path: "labs", version: "1" })
export class LabsController {
  constructor(private readonly flags: FeatureFlagsService) {}

  @Get()
  @RequirePermission("workspace.read")
  @ZodResponse({ status: 200, type: LabsListDto })
  async list() {
    return { items: await this.flags.labs() }
  }

  @Put(":key")
  @RequirePermission("workspace.update")
  @ZodResponse({ status: 200, type: LabsListDto })
  async set(
    @Param("key", flagKey) key: FlagKey,
    @Body() body: SetLabsFeatureDto
  ) {
    return { items: await this.flags.setLabs(key, body.enabled) }
  }
}
