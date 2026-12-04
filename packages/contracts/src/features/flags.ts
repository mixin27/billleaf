import { z } from "zod"

import type { FeatureKey, LimitKey, PlanKey } from "../billing/plans.js"
import { PLANS } from "../billing/plans.js"

/**
 * Feature flags (ADR-0030): is a feature on for this workspace? Answered
 * before the plan (entitlements) and the member's permissions. The catalog
 * is code; the rule for each flag is stored by platform admins.
 */

/** What the server must be set up for (env), e.g. an AI provider key. */
export const capabilitySchema = z.enum(["receiptScanner"])
export type Capability = z.infer<typeof capabilitySchema>

/** The mobile app sends "ios/1.4.0" or "android/1.4.0" (ADR-0030). */
export const CLIENT_HEADER = "x-billleaf-client"

/** "android/1.4.0" → { platform, version }; null when absent or malformed. */
export function parseClientHeader(
  value: string | null | undefined
): { platform: "ios" | "android"; version: string } | null {
  const m = /^(ios|android)\/(\d+\.\d+\.\d+)$/.exec(value?.trim() ?? "")
  return m ? { platform: m[1] as "ios" | "android", version: m[2]! } : null
}

export const flagStageSchema = z.enum(["off", "internal", "beta", "ga"])
export type FlagStage = z.infer<typeof flagStageSchema>

type FlagDefinition = {
  label: string
  description: string
  /** release: removed once launched to everyone. ops: a permanent switch. */
  kind: "release" | "ops"
  /** The stage when no rule has been saved. */
  defaultStage: FlagStage
  requires?: Capability
  /** Plan entitlement checked after the flag: a feature, or a limit above 0. */
  planFeature?: FeatureKey
  planLimit?: LimitKey
}

export const FEATURE_FLAGS = {
  receiptScanning: {
    label: "Receipt scanning",
    description:
      "Reads a receipt photo or PDF with AI and fills in the expense or cashbook entry.",
    kind: "ops",
    defaultStage: "ga",
    requires: "receiptScanner",
    planLimit: "receiptScansPerMonth",
  },
} as const satisfies Record<string, FlagDefinition>

export type FlagKey = keyof typeof FEATURE_FLAGS
export const FLAG_KEYS = Object.keys(FEATURE_FLAGS) as FlagKey[]
export const flagKeySchema = z.enum(FLAG_KEYS as [FlagKey, ...FlagKey[]])

export const STAGE_LABELS: Record<FlagStage, string> = {
  off: "Off",
  internal: "Internal",
  beta: "Beta",
  ga: "Everyone",
}

const workspaceIds = z.array(z.uuid()).max(500)

/** What a platform admin saves for a flag. */
export const flagRuleSchema = z.object({
  stage: flagStageSchema,
  /** Workspaces that get it in internal and beta. */
  allow: workspaceIds.default([]),
  /** Workspaces that never get it, whatever the stage. */
  deny: workspaceIds.default([]),
  note: z.string().trim().max(500).nullable().default(null),
})
export type FlagRule = z.infer<typeof flagRuleSchema>
export type FlagRuleInput = z.input<typeof flagRuleSchema>

export function defaultRule(key: FlagKey): FlagRule {
  return {
    stage: FEATURE_FLAGS[key].defaultStage,
    allow: [],
    deny: [],
    note: null,
  }
}

/**
 * on: use it. beta: use it, marked Beta. locked: on, but the plan doesn't
 * include it (offer an upgrade). hidden: show nothing.
 */
export const featureStateSchema = z.enum(["on", "beta", "locked", "hidden"])
export type FeatureState = z.infer<typeof featureStateSchema>

export const featureReasonSchema = z.enum([
  "capability_missing",
  "disabled",
  "denied",
  "not_targeted",
  "internal",
  "targeted",
  "default",
  "plan",
])
export type FeatureReason = z.infer<typeof featureReasonSchema>

export type FeatureContext = {
  workspaceId: string | null
  isPlatformAdmin: boolean
  plan: PlanKey
  capabilities: ReadonlySet<Capability>
}

export type FeatureEvaluation = { state: FeatureState; reason: FeatureReason }

/** Whether a state means the feature can be used now. */
export const isFeatureOn = (state: FeatureState | undefined) =>
  state === "on" || state === "beta"

/**
 * The one place a flag is decided. First match wins: server set up →
 * deny list → stage and targeting → plan → beta badge.
 */
export function evaluateFeature(
  key: FlagKey,
  rule: FlagRule,
  ctx: FeatureContext
): FeatureEvaluation {
  const flag: FlagDefinition = FEATURE_FLAGS[key]
  const hidden = (reason: FeatureReason): FeatureEvaluation => ({
    state: "hidden",
    reason,
  })
  if (flag.requires && !ctx.capabilities.has(flag.requires))
    return hidden("capability_missing")
  const ws = ctx.workspaceId
  if (ws && rule.deny.includes(ws)) return hidden("denied")

  let reason: FeatureReason
  const listed = ws !== null && rule.allow.includes(ws)
  switch (rule.stage) {
    case "off":
      return hidden("disabled")
    case "internal":
      if (ctx.isPlatformAdmin) reason = "internal"
      else if (listed) reason = "targeted"
      else return hidden("not_targeted")
      break
    case "beta":
      if (listed) reason = "targeted"
      else if (ctx.isPlatformAdmin) reason = "internal"
      else return hidden("not_targeted")
      break
    case "ga":
      reason = "default"
      break
  }

  const plan = PLANS[ctx.plan]
  const limits: Record<LimitKey, number | null> = plan.limits
  const inPlan =
    (!flag.planFeature || plan.features[flag.planFeature]) &&
    (!flag.planLimit || limits[flag.planLimit] !== 0)
  if (!inPlan) return { state: "locked", reason: "plan" }
  return { state: rule.stage === "ga" ? "on" : "beta", reason }
}

/** Per-flag states, as sent to the apps in /v1/me. */
export const featureStatesSchema = z.record(flagKeySchema, featureStateSchema)
export type FeatureStates = Record<FlagKey, FeatureState>

/** What the public pages (pricing) may know: features open to everyone. */
export const publicFeaturesSchema = z.record(flagKeySchema, z.boolean())
export type PublicFeatures = Record<FlagKey, boolean>

// ── Admin ────────────────────────────────────────────────────────────────

const workspaceRef = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
})

export const adminFeatureSchema = z.object({
  key: flagKeySchema,
  label: z.string(),
  description: z.string(),
  kind: z.enum(["release", "ops"]),
  defaultStage: flagStageSchema,
  /** Null when nothing is needed; else whether this server is set up. */
  setUp: z.boolean().nullable(),
  /** What to set when it isn't, e.g. "RECEIPT_SCANNER and ANTHROPIC_API_KEY". */
  setUpHint: z.string().nullable(),
  rule: flagRuleSchema,
  /** True once an admin has saved a rule (else the default applies). */
  saved: z.boolean(),
  allow: z.array(workspaceRef),
  deny: z.array(workspaceRef),
  updatedAt: z.iso.datetime().nullable(),
})
export type AdminFeature = z.infer<typeof adminFeatureSchema>

export const adminFeatureListSchema = z.object({
  items: z.array(adminFeatureSchema),
})

/** Workspaces are picked by slug in the admin page. */
export const saveFlagRuleSchema = z.object({
  stage: flagStageSchema,
  allow: z.array(z.string().trim().min(1).max(100)).max(500).default([]),
  deny: z.array(z.string().trim().min(1).max(100)).max(500).default([]),
  note: z.string().trim().max(500).nullable().default(null),
})
export type SaveFlagRuleInput = z.input<typeof saveFlagRuleSchema>
export type SaveFlagRule = z.output<typeof saveFlagRuleSchema>

export const featureCheckQuerySchema = z.object({
  workspace: z.string().trim().min(1).max(100),
})

export const featureCheckSchema = z.object({
  workspace: workspaceRef,
  state: featureStateSchema,
  reason: featureReasonSchema,
})
export type FeatureCheck = z.infer<typeof featureCheckSchema>

export const FEATURE_REASON_LABELS: Record<FeatureReason, string> = {
  capability_missing: "The server isn't set up for it",
  disabled: "Switched off",
  denied: "On the deny list",
  not_targeted: "Not in this stage's audience",
  internal: "A platform admin's workspace",
  targeted: "On the allow list",
  default: "On for everyone",
  plan: "The plan doesn't include it",
}

/** The flag a plan limit belongs to: hide the limit while the flag is off. */
export function flagForLimit(limit: LimitKey): FlagKey | undefined {
  return FLAG_KEYS.find(
    (k) => (FEATURE_FLAGS[k] as FlagDefinition).planLimit === limit
  )
}
