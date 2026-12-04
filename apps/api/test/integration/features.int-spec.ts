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

/**
 * The guard answers before the file is read, so an empty body is enough.
 * From its own address: scans are rate-limited per IP, and the receipt-scan
 * tests need their share.
 */
const scan = async (c: Client) =>
  JSON.parse(
    (
      await t.app.inject({
        method: "POST",
        url: "/v1/expenses/receipt-scan",
        remoteAddress: "10.30.0.1",
        headers: { ...c.headers(), "content-type": "application/json" },
        payload: "{}",
      })
    ).body
  ).code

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

  it("Labs opt-ins, rollouts and a minimum app version", async () => {
    const owner = new Client(t)
    await owner.signUp("Labs Owner")
    const ws = await owner.createWorkspace("Labby")
    const other = new Client(t)
    await other.signUp("Rollout Owner")
    const otherWs = await other.createWorkspace("Rolled")

    // Not open to opt-ins yet: nothing in Labs, and turning it on is refused.
    await admin.put("/v1/admin/features/receiptScanning", { stage: "beta" })
    expect((await owner.get("/v1/labs")).body.items).toEqual([])
    const refused = await owner.put("/v1/labs/receiptScanning", {
      enabled: true,
    })
    expect(refused.status).toBe(409)
    expect(refused.body.code).toBe("feature_not_in_labs")

    // Open to opt-ins: the owner turns it on and gets the beta.
    await admin.put("/v1/admin/features/receiptScanning", {
      stage: "beta",
      labs: true,
    })
    expect((await owner.get("/v1/labs")).body.items).toEqual([
      expect.objectContaining({
        key: "receiptScanning",
        enabled: false,
        state: "hidden",
      }),
    ])
    const on = await owner.put("/v1/labs/receiptScanning", { enabled: true })
    expect(on.status).toBe(200)
    expect(on.body.items[0]).toMatchObject({ enabled: true, state: "beta" })
    expect(await scanState(owner)).toBe("beta")
    expect(await scan(owner)).not.toBe("feature_unavailable")
    expect(await scanState(other)).toBe("hidden")
    const listed = (await admin.get("/v1/admin/features")).body.items[0]
    expect(listed.optIns).toBeGreaterThanOrEqual(1)
    expect(
      (
        await admin.get(
          `/v1/admin/features/receiptScanning/check?workspace=${ws.slug}`
        )
      ).body
    ).toMatchObject({ state: "beta", reason: "opted_in" })

    // A full rollout reaches every workspace, marked beta.
    await admin.put("/v1/admin/features/receiptScanning", {
      stage: "beta",
      labs: true,
      rolloutPercent: 100,
    })
    expect(
      (
        await admin.get(
          `/v1/admin/features/receiptScanning/check?workspace=${otherWs.slug}`
        )
      ).body
    ).toMatchObject({ state: "beta", reason: "rollout" })

    // Old mobile builds are left out; the web and newer builds aren't.
    await admin.put("/v1/admin/features/receiptScanning", {
      stage: "ga",
      minAppVersion: "1.5.0",
    })
    const asApp = async (version: string) =>
      JSON.parse(
        (
          await t.app.inject({
            method: "GET",
            url: "/v1/me",
            headers: {
              ...owner.headers(),
              "x-billleaf-client": `android/${version}`,
            },
          })
        ).body
      ).features.receiptScanning
    expect(await asApp("1.4.0")).toBe("hidden")
    expect(await asApp("1.5.0")).toBe("on")
    expect(await scanState(owner)).toBe("on")
    expect(
      (
        await admin.put("/v1/admin/features/receiptScanning", {
          stage: "ga",
          minAppVersion: "1.5",
        })
      ).status
    ).toBe(422)

    // Turning it off again in Labs is audited for the workspace.
    await owner.put("/v1/labs/receiptScanning", { enabled: false })
    const audits = await t.db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.workspaceId, ws.id),
          eq(auditLogs.resourceType, "feature")
        )
      )
    expect(audits.map((a) => a.action).sort()).toEqual([
      "feature.labs.off",
      "feature.labs.on",
    ])
  })
})
