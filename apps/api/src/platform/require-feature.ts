import {
  applyDecorators,
  type CanActivate,
  type ExecutionContext,
  Injectable,
  SetMetadata,
  UseGuards,
} from "@nestjs/common"
import { Reflector } from "@nestjs/core"
import type { FlagKey } from "@workspace/contracts"

import { FeatureFlagsService } from "./feature-flags.service.js"

const FEATURE_KEY = "billleaf:feature"

/** Refuses the request (403 `feature_unavailable`) unless the flag is on. */
@Injectable()
export class FeatureGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly flags: FeatureFlagsService
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const key = this.reflector.getAllAndOverride<FlagKey | undefined>(
      FEATURE_KEY,
      [context.getHandler(), context.getClass()]
    )
    if (key) await this.flags.assertOn(key)
    return true
  }
}

/**
 * Route needs a feature flag to be on for the workspace (ADR-0030). Runs
 * after the workspace guard, so put it with `@RequirePermission(...)`.
 */
export const RequireFeature = (key: FlagKey) =>
  applyDecorators(SetMetadata(FEATURE_KEY, key), UseGuards(FeatureGuard))
