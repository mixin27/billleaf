import {
  ForbiddenException,
  Inject,
  Injectable,
  UnprocessableEntityException,
} from "@nestjs/common"
import {
  type AdminFeature,
  type Capability,
  defaultRule,
  evaluateFeature,
  FEATURE_FLAGS,
  type FeatureCheck,
  type FeatureEvaluation,
  type FeatureStates,
  FLAG_KEYS,
  type FlagKey,
  type FlagRule,
  flagRuleSchema,
  isFeatureOn,
  type PublicFeatures,
  type SaveFlagRuleInput,
  saveFlagRuleSchema,
} from "@workspace/contracts"
import { organization, user } from "@workspace/db"
import { eq, inArray } from "drizzle-orm"

import { AdminAccessService } from "../admin/admin-access.service.js"
import { EntitlementsService } from "../billing/entitlements.service.js"
import { RequestContext } from "../common/context/request-context.js"
import { ENV, type Env } from "../core/config/env.js"
import { InjectDb, type Database } from "../core/database/database.module.js"
import { AuditService } from "../iam/audit/audit.service.js"
import { PlatformSettingsService } from "./platform-settings.service.js"

const settingKey = (key: FlagKey) => `feature:${key}`

/** What to set on the server when a capability is missing. */
const CAPABILITY_HINTS: Record<Capability, string> = {
  receiptScanner: "RECEIPT_SCANNER=anthropic and ANTHROPIC_API_KEY",
}

/**
 * Feature flags (ADR-0030). Rules live in platform settings; the decision
 * is `evaluateFeature` in contracts, so the API and the admin "check" agree.
 * The API enforces flags (@RequireFeature); the apps only hide things.
 */
@Injectable()
export class FeatureFlagsService {
  private readonly caps: ReadonlySet<Capability>

  constructor(
    private readonly settings: PlatformSettingsService,
    private readonly ctx: RequestContext,
    private readonly entitlements: EntitlementsService,
    private readonly adminAccess: AdminAccessService,
    private readonly audit: AuditService,
    @InjectDb() private readonly db: Database,
    @Inject(ENV) env: Env
  ) {
    const caps = new Set<Capability>()
    if (env.RECEIPT_SCANNER !== "off") caps.add("receiptScanner")
    this.caps = caps
  }

  get capabilities(): ReadonlySet<Capability> {
    return this.caps
  }

  async rule(key: FlagKey): Promise<FlagRule> {
    const stored = await this.settings.get<unknown>(settingKey(key))
    const parsed = stored ? flagRuleSchema.safeParse(stored) : null
    return parsed?.success ? parsed.data : defaultRule(key)
  }

  /**
   * Every flag for the current request's workspace and person. Pass
   * `isPlatformAdmin` when the caller already knows (it saves a lookup).
   */
  async evaluateAll(isPlatformAdmin?: boolean): Promise<FeatureStates> {
    const out = {} as FeatureStates
    const admin = lazy(async () => isPlatformAdmin ?? this.currentUserIsAdmin())
    const plan = lazy(() =>
      this.ctx.hasWorkspace
        ? this.entitlements.plan()
        : Promise.resolve("free" as const)
    )
    for (const key of FLAG_KEYS)
      out[key] = (await this.evaluateWith(key, admin, plan)).state
    return out
  }

  async evaluate(key: FlagKey): Promise<FeatureEvaluation> {
    return this.evaluateWith(
      key,
      lazy(() => this.currentUserIsAdmin()),
      lazy(() => this.entitlements.plan())
    )
  }

  /** Throws `feature_unavailable` unless the feature is on (beta counts). */
  async assertOn(key: FlagKey) {
    const { state } = await this.evaluate(key)
    if (isFeatureOn(state)) return
    throw new ForbiddenException({
      message:
        state === "locked"
          ? `${FEATURE_FLAGS[key].label} isn't included in your plan. Upgrade to use it.`
          : `${FEATURE_FLAGS[key].label} isn't available for this workspace.`,
      code: state === "locked" ? "feature_not_in_plan" : "feature_unavailable",
    })
  }

  /** Features open to everyone (the pricing page may mention them). */
  async publicFeatures(): Promise<PublicFeatures> {
    const out = {} as PublicFeatures
    for (const key of FLAG_KEYS) {
      const flag: { requires?: Capability } = FEATURE_FLAGS[key]
      out[key] =
        (!flag.requires || this.caps.has(flag.requires)) &&
        (await this.rule(key)).stage === "ga"
    }
    return out
  }

  // ── Admin ──────────────────────────────────────────────────────────────

  async list(): Promise<AdminFeature[]> {
    const rows = await this.settings.rows(FLAG_KEYS.map(settingKey))
    const items: AdminFeature[] = []
    for (const key of FLAG_KEYS) {
      const row = rows.find((r) => r.key === settingKey(key))
      items.push(await this.adminView(key, row?.updatedAt ?? null, !!row))
    }
    return items
  }

  async save(key: FlagKey, input: SaveFlagRuleInput): Promise<AdminFeature> {
    const body = saveFlagRuleSchema.parse(input)
    const [allow, deny] = await Promise.all([
      this.idsForSlugs(body.allow),
      this.idsForSlugs(body.deny),
    ])
    const rule: FlagRule = { stage: body.stage, allow, deny, note: body.note }
    const before = await this.rule(key)
    await this.settings.set(settingKey(key), rule)
    await this.audit.record("platform.feature.updated", {
      workspaceId: null,
      resourceType: "platform_setting",
      resourceId: settingKey(key),
      metadata: {
        stage: rule.stage,
        previousStage: before.stage,
        allow: allow.length,
        deny: deny.length,
      },
    })
    return this.adminView(key, new Date(), true)
  }

  /** How the flag comes out for an ordinary member of a workspace. */
  async check(key: FlagKey, slug: string): Promise<FeatureCheck> {
    const [ws] = await this.workspaces("slug", [slug.trim().toLowerCase()])
    if (!ws)
      throw new UnprocessableEntityException({
        message: `No workspace "${slug}"`,
        code: "workspace_not_found",
      })
    const result = evaluateFeature(key, await this.rule(key), {
      workspaceId: ws.id,
      isPlatformAdmin: false,
      plan: await this.entitlements.planFor(ws.id),
      capabilities: this.caps,
    })
    return { workspace: ws, ...result }
  }

  private async evaluateWith(
    key: FlagKey,
    admin: () => Promise<boolean>,
    plan: () => ReturnType<EntitlementsService["plan"]>
  ): Promise<FeatureEvaluation> {
    const rule = await this.rule(key)
    const flag: { requires?: Capability } = FEATURE_FLAGS[key]
    // Skip lookups that can't change the answer.
    const needsAdmin = rule.stage === "internal" || rule.stage === "beta"
    const ready = !flag.requires || this.caps.has(flag.requires)
    return evaluateFeature(key, rule, {
      workspaceId: this.ctx.hasWorkspace ? this.ctx.workspaceId : null,
      isPlatformAdmin: ready && needsAdmin ? await admin() : false,
      plan: ready && rule.stage !== "off" ? await plan() : "free",
      capabilities: this.caps,
    })
  }

  private async currentUserIsAdmin(): Promise<boolean> {
    const id = this.ctx.optionalUserId
    if (!id || this.ctx.apiKeyId) return false
    const [row] = await this.db
      .select({ email: user.email })
      .from(user)
      .where(eq(user.id, id))
      .limit(1)
    return this.adminAccess.isAdminEmail(row?.email)
  }

  private async adminView(
    key: FlagKey,
    updatedAt: Date | null,
    saved: boolean
  ): Promise<AdminFeature> {
    const flag: (typeof FEATURE_FLAGS)[FlagKey] & { requires?: Capability } =
      FEATURE_FLAGS[key]
    const rule = await this.rule(key)
    const named = await this.workspaces("id", [...rule.allow, ...rule.deny])
    const pick = (ids: string[]) =>
      ids.flatMap((id) => named.filter((w) => w.id === id))
    return {
      key,
      label: flag.label,
      description: flag.description,
      kind: flag.kind,
      defaultStage: flag.defaultStage,
      setUp: flag.requires ? this.caps.has(flag.requires) : null,
      setUpHint: flag.requires ? CAPABILITY_HINTS[flag.requires] : null,
      rule,
      saved,
      allow: pick(rule.allow),
      deny: pick(rule.deny),
      updatedAt: updatedAt?.toISOString() ?? null,
    }
  }

  private async idsForSlugs(slugs: string[]): Promise<string[]> {
    const wanted = [...new Set(slugs.map((s) => s.toLowerCase()))]
    const found = await this.workspaces("slug", wanted)
    const missing = wanted.filter((s) => !found.some((w) => w.slug === s))
    if (missing.length)
      throw new UnprocessableEntityException({
        message: `No workspace ${missing.map((s) => `"${s}"`).join(", ")}`,
        code: "workspace_not_found",
      })
    return found.map((w) => w.id)
  }

  private async workspaces(by: "id" | "slug", values: string[]) {
    if (!values.length) return []
    return this.db
      .select({
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
      })
      .from(organization)
      .where(inArray(organization[by], values))
  }
}

/** Runs `fn` once, on first use. */
function lazy<T>(fn: () => Promise<T>): () => Promise<T> {
  let p: Promise<T> | undefined
  return () => (p ??= fn())
}
