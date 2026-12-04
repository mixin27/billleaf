import { describe, expect, it } from "vitest"

import {
  defaultRule,
  compareVersions,
  evaluateFeature,
  parseClientHeader,
  rolloutBucket,
  type FeatureContext,
  type FlagRule,
} from "./flags.js"

const WS = "11111111-1111-4111-8111-111111111111"
const OTHER = "22222222-2222-4222-8222-222222222222"
const ctx = (over: Partial<FeatureContext> = {}): FeatureContext => ({
  workspaceId: WS,
  isPlatformAdmin: false,
  plan: "pro",
  capabilities: new Set(["receiptScanner"]),
  optedIn: new Set(),
  client: null,
  ...over,
})
const rule = (over: Partial<FlagRule> = {}): FlagRule => ({
  ...defaultRule("receiptScanning"),
  ...over,
})
const run = (r: FlagRule, c = ctx()) => evaluateFeature("receiptScanning", r, c)

describe("evaluateFeature", () => {
  it("is on for everyone by default when the server is set up", () => {
    expect(run(rule())).toEqual({ state: "on", reason: "default" })
  })

  it("is hidden when the server isn't set up, whatever the stage", () => {
    for (const stage of ["off", "internal", "beta", "ga"] as const)
      expect(
        run(rule({ stage, allow: [WS] }), ctx({ capabilities: new Set() }))
      ).toEqual({ state: "hidden", reason: "capability_missing" })
  })

  it("off hides it from everyone, admins and the allow list too", () => {
    expect(
      run(rule({ stage: "off", allow: [WS] }), ctx({ isPlatformAdmin: true }))
    ).toEqual({ state: "hidden", reason: "disabled" })
  })

  it("the deny list wins over every stage", () => {
    expect(run(rule({ deny: [WS] }))).toEqual({
      state: "hidden",
      reason: "denied",
    })
    expect(run(rule({ stage: "beta", allow: [WS], deny: [WS] }))).toMatchObject(
      { state: "hidden" }
    )
  })

  it("internal: platform admins and the allow list, as beta", () => {
    const internal = rule({ stage: "internal", allow: [OTHER] })
    expect(run(internal)).toEqual({ state: "hidden", reason: "not_targeted" })
    expect(run(internal, ctx({ isPlatformAdmin: true }))).toEqual({
      state: "beta",
      reason: "internal",
    })
    expect(run(internal, ctx({ workspaceId: OTHER }))).toEqual({
      state: "beta",
      reason: "targeted",
    })
  })

  it("beta: the allow list (and admins), marked beta", () => {
    const beta = rule({ stage: "beta", allow: [WS] })
    expect(run(beta)).toEqual({ state: "beta", reason: "targeted" })
    expect(run(beta, ctx({ workspaceId: OTHER }))).toMatchObject({
      state: "hidden",
    })
    expect(run(beta, ctx({ workspaceId: null }))).toMatchObject({
      state: "hidden",
    })
  })
})

describe("rollouts, Labs and app versions", () => {
  const ids = Array.from(
    { length: 1000 },
    (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`
  )

  it("buckets are stable, spread evenly, and growing only adds workspaces", () => {
    expect(rolloutBucket("receiptScanning", WS)).toBe(
      rolloutBucket("receiptScanning", WS)
    )
    const share = (pct: number) =>
      ids.filter(
        (id) =>
          run(
            rule({ stage: "beta", rolloutPercent: pct }),
            ctx({ workspaceId: id })
          ).state === "beta"
      )
    const ten = share(10)
    const thirty = share(30)
    expect(ten.length).toBeGreaterThan(50)
    expect(ten.length).toBeLessThan(150)
    expect(thirty.length).toBeGreaterThan(220)
    expect(thirty.length).toBeLessThan(380)
    expect(ten.every((id) => thirty.includes(id))).toBe(true)
    expect(share(0)).toEqual([])
    expect(share(100)).toHaveLength(1000)
  })

  it("Labs opt-ins count only while the beta is open to them", () => {
    const optedIn = ctx({ optedIn: new Set(["receiptScanning"]) })
    expect(run(rule({ stage: "beta", labs: true }), optedIn)).toEqual({
      state: "beta",
      reason: "opted_in",
    })
    expect(run(rule({ stage: "beta", labs: false }), optedIn)).toMatchObject({
      state: "hidden",
    })
    expect(run(rule({ stage: "internal", labs: true }), optedIn)).toMatchObject(
      { state: "hidden" }
    )
  })

  it("old mobile builds don't get it; the web always can", () => {
    const r = rule({ minAppVersion: "1.5.0" })
    const app = (version: string) =>
      run(r, ctx({ client: { platform: "android", version } }))
    expect(app("1.4.9")).toEqual({ state: "hidden", reason: "app_too_old" })
    expect(app("1.5.0").state).toBe("on")
    expect(app("1.10.0").state).toBe("on")
    expect(run(r).state).toBe("on")
    expect(compareVersions("2.0.0", "1.99.99")).toBe(1)
    expect(compareVersions("1.2.3", "1.2.3")).toBe(0)
  })
})

describe("parseClientHeader", () => {
  it("reads the mobile app and version, and ignores anything else", () => {
    expect(parseClientHeader("android/1.4.0")).toEqual({
      platform: "android",
      version: "1.4.0",
    })
    expect(parseClientHeader("ios/2.10.3")).toMatchObject({ platform: "ios" })
    for (const bad of [undefined, "", "web/1.0.0", "ios/1.4", "ios/1.4.0; x"])
      expect(parseClientHeader(bad)).toBeNull()
  })
})
