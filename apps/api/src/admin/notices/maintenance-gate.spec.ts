import { describe, expect, it } from "vitest"

import { maintenanceExempt } from "./maintenance-gate.js"

describe("maintenanceExempt", () => {
  it.each([
    "/health",
    "/health/live",
    "/v1/public/status",
    "/api/auth/sign-in/email",
    "/v1/admin/maintenance",
  ])("lets %s through", (path) => expect(maintenanceExempt(path)).toBe(true))

  it.each([
    "/v1/me",
    "/v1/invoices",
    "/v1/public/portal/abc",
    "/v1/administrators",
    "/healthy",
  ])("blocks %s", (path) => expect(maintenanceExempt(path)).toBe(false))
})
