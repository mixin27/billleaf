import { auditLogs, user } from "@workspace/db"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { Client, startApp, type TestApp } from "./harness.js"

let t: TestApp
let admin: Client

beforeAll(async () => {
  t = await startApp()
  admin = new Client(t)
  await admin.signUp("Features Admin", "features.admin@example.test")
  await t.db
    .update(user)
    .set({ twoFactorEnabled: true })
    .where(eq(user.email, "features.admin@example.test"))
  admin.forgetSessionCache()
})

afterAll(async () => {
  // Leave the shared rule as the default for the other test files.
  await admin?.put("/v1/admin/features/receiptScanning", { stage: "ga" })
  await t?.close()
})

const scanState = async (c: Client) =>
  (await c.get("/v1/me")).body.features.receiptScanning

/** The guard answers before the file is read, so an empty body is enough. */
const scan = async (c: Client) =>
  (await c.post("/v1/expenses/receipt-scan", {})).body.code

describe("feature flags (ADR-0030)", () => {
  it("stages, allow and deny lists decide the flag, and the API enforces it", async () => {
    const owner = new Client(t)
    await owner.signUp("Flag Owner")
    const ws = await owner.createWorkspace("Flagged")
    const other = new Client(t)
    await other.signUp("Other Owner")
    const otherWs = await other.createWorkspace("Elsewhere")
    await admin.createWorkspace("Staff")

    // Default: on for everyone (the test server has the fake scanner).
    expect(await scanState(owner)).toBe("on")
    expect((await owner.get("/v1/receipt-scan")).body.enabled).toBe(true)
    expect(
      (await new Client(t).get("/v1/public/status")).body.features
    ).toEqual({ receiptScanning: true })
    const list = (await admin.get("/v1/admin/features")).body.items
    expect(list[0]).toMatchObject({
      key: "receiptScanning",
      setUp: true,
      saved: false,
      rule: { stage: "ga" },
    })

    // Off: hidden everywhere, and the scan routes refuse.
    const off = await admin.put("/v1/admin/features/receiptScanning", {
      stage: "off",
      note: "Paused while the API key is missing",
    })
    expect(off.status).toBe(200)
    expect(off.body).toMatchObject({ saved: true, rule: { stage: "off" } })
    expect(await scanState(owner)).toBe("hidden")
    expect(await scan(owner)).toBe("feature_unavailable")
    expect((await owner.get("/v1/receipt-scan")).body.enabled).toBe(false)
    expect(
      (await new Client(t).get("/v1/public/status")).body.features
        .receiptScanning
    ).toBe(false)

    // Internal: platform admins and the allow list, marked beta.
    await admin.put("/v1/admin/features/receiptScanning", {
      stage: "internal",
      allow: [ws.slug],
    })
    expect(await scanState(admin)).toBe("beta")
    expect(await scanState(owner)).toBe("beta")
    expect(await scanState(other)).toBe("hidden")
    expect(await scan(other)).toBe("feature_unavailable")
    expect(await scan(owner)).not.toBe("feature_unavailable")
    const check = await admin.get(
      `/v1/admin/features/receiptScanning/check?workspace=${otherWs.slug}`
    )
    expect(check.body).toMatchObject({
      workspace: { id: otherWs.id },
      state: "hidden",
      reason: "not_targeted",
    })

    // The deny list wins, even at "everyone".
    const denied = await admin.put("/v1/admin/features/receiptScanning", {
      stage: "ga",
      deny: [otherWs.slug],
    })
    expect(denied.body.deny).toEqual([
      { id: otherWs.id, name: "Elsewhere", slug: otherWs.slug },
    ])
    expect(await scanState(owner)).toBe("on")
    expect(await scanState(other)).toBe("hidden")

    // Unknown workspaces are refused; changes are audited.
    const unknown = await admin.put("/v1/admin/features/receiptScanning", {
      stage: "beta",
      allow: ["no-such-workspace"],
    })
    expect(unknown.status).toBe(422)
    expect(unknown.body.code).toBe("workspace_not_found")
    const audits = await t.db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.action, "platform.feature.updated"),
          eq(auditLogs.resourceId, "feature:receiptScanning")
        )
      )
    expect(audits.length).toBeGreaterThanOrEqual(3)

    // Only platform admins reach the admin routes.
    expect((await owner.get("/v1/admin/features")).status).toBe(404)
    expect(
      (await owner.put("/v1/admin/features/receiptScanning", { stage: "ga" }))
        .status
    ).toBe(404)
    expect(
      (await admin.put("/v1/admin/features/nope", { stage: "ga" })).status
    ).toBe(400)
  })
})
