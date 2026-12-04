import { Global, Module } from "@nestjs/common"

import { AdminAccessModule } from "../admin/admin-access.module.js"
import { IamModule } from "../iam/iam.module.js"
import { FeatureFlagsService } from "./feature-flags.service.js"
import { FeaturesController } from "./features.controller.js"
import { LabsController } from "./labs.controller.js"
import { PlatformSettingsService } from "./platform-settings.service.js"
import { FeatureGuard } from "./require-feature.js"

/**
 * Platform settings and feature flags (ADR-0030). Global so any module can
 * use `@RequireFeature` or ask FeatureFlagsService.
 */
@Global()
@Module({
  imports: [IamModule, AdminAccessModule],
  controllers: [FeaturesController, LabsController],
  providers: [PlatformSettingsService, FeatureFlagsService, FeatureGuard],
  exports: [PlatformSettingsService, FeatureFlagsService, FeatureGuard],
})
export class PlatformModule {}
