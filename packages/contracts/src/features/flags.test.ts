import { describe, expect, it } from "vitest"

import {
  defaultRule,
  evaluateFeature,
  parseClientHeader,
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
