import { Injectable } from "@nestjs/common"
import type { Maintenance, SetMaintenanceInput } from "@workspace/contracts"

import { AuditService } from "../../iam/audit/audit.service.js"
import { PlatformSettingsService } from "../../platform/platform-settings.service.js"

const KEY = "maintenance"

export const MAINTENANCE_OFF: Maintenance = {
  on: false,
  message: null,
  until: null,
}

/**
 * Maintenance mode, a platform setting (cached; every request checks it).
 * Fails open (off) if neither Valkey nor the DB answers.
 */
@Injectable()
export class MaintenanceService {
  constructor(
    private readonly settings: PlatformSettingsService,
    private readonly audit: AuditService
  ) {}

  async get(): Promise<Maintenance> {
    return (await this.settings.get<Maintenance>(KEY)) ?? MAINTENANCE_OFF
  }

  async set(input: SetMaintenanceInput): Promise<Maintenance> {
    const value: Maintenance = input.on
      ? { on: true, message: input.message ?? null, until: input.until ?? null }
      : MAINTENANCE_OFF
    await this.settings.set(KEY, value)
    await this.audit.record(
      value.on ? "platform.maintenance.on" : "platform.maintenance.off",
      {
        workspaceId: null,
        resourceType: "platform_setting",
        resourceId: KEY,
        metadata: { message: value.message, until: value.until },
      }
    )
    return value
  }
}
