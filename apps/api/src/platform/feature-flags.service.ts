import {
  ConflictException,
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
  type LabsFeature,
  type PublicFeatures,
  type SaveFlagRuleInput,
  saveFlagRuleSchema,
} from "@workspace/contracts"
import { organization, user, workspaceFeatureOptins } from "@workspace/db"
import { and, count, eq, inArray } from "drizzle-orm"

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
    const optedIn = lazy(() => this.optedIn())
    for (const key of FLAG_KEYS)
      out[key] = (await this.evaluateWith(key, { admin, plan, optedIn })).state
    return out
  }

  async evaluate(key: FlagKey): Promise<FeatureEvaluation> {
    return this.evaluateWith(key, {
      admin: lazy(() => this.currentUserIsAdmin()),
      plan: lazy(() => this.entitlements.plan()),
      optedIn: lazy(() => this.optedIn()),
    })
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
    const rule: FlagRule = {
      stage: body.stage,
      allow,
      deny,
      rolloutPercent: body.rolloutPercent,
      labs: body.labs,
      minAppVersion: body.minAppVersion,
      note: body.note,
    }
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
        rolloutPercent: rule.rolloutPercent,
        labs: rule.labs,
        minAppVersion: rule.minAppVersion,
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
      optedIn: await this.optedIn(ws.id),
      client: null,
    })
    return { workspace: ws, ...result }
  }

  private async evaluateWith(
    key: FlagKey,
    lookups: {
      admin: () => Promise<boolean>
      plan: () => ReturnType<EntitlementsService["plan"]>
      optedIn: () => Promise<ReadonlySet<FlagKey>>
    }
  ): Promise<FeatureEvaluation> {
    const rule = await this.rule(key)
    const flag: { requires?: Capability } = FEATURE_FLAGS[key]
    // Skip lookups that can't change the answer.
    const needsAdmin = rule.stage === "internal" || rule.stage === "beta"
    const ready = !flag.requires || this.caps.has(flag.requires)
    return evaluateFeature(key, rule, {
      workspaceId: this.ctx.hasWorkspace ? this.ctx.workspaceId : null,
      isPlatformAdmin: ready && needsAdmin ? await lookups.admin() : false,
      plan: ready && rule.stage !== "off" ? await lookups.plan() : "free",
      capabilities: this.caps,
      optedIn:
        ready && rule.stage === "beta" && rule.labs
          ? await lookups.optedIn()
          : new Set(),
      client: this.ctx.client,
    })
  }

  /** Betas a workspace turned on in Labs (default: the current one). */
  private async optedIn(workspaceId?: string): Promise<ReadonlySet<FlagKey>> {
    const ws =
      workspaceId ?? (this.ctx.hasWorkspace ? this.ctx.workspaceId : null)
    if (!ws) return new Set()
    const rows = await this.db
      .select({ key: workspaceFeatureOptins.featureKey })
      .from(workspaceFeatureOptins)
      .where(eq(workspaceFeatureOptins.workspaceId, ws))
    return new Set(
      rows.map((r) => r.key).filter((k): k is FlagKey => k in FEATURE_FLAGS)
    )
  }

  // ── Labs ───────────────────────────────────────────────────────────────

  /** Betas open to opt-ins (set up on this server), for Settings → Labs. */
  async labs(): Promise<LabsFeature[]> {
    const mine = await this.optedIn()
    const states = await this.evaluateAll()
    const items: LabsFeature[] = []
    for (const key of FLAG_KEYS) {
      if (!(await this.inLabs(key))) continue
      const flag = FEATURE_FLAGS[key]
      items.push({
        key,
        label: flag.label,
        description: flag.description,
        enabled: mine.has(key),
        state: states[key],
      })
    }
    return items
  }

  async setLabs(key: FlagKey, enabled: boolean): Promise<LabsFeature[]> {
    if (enabled && !(await this.inLabs(key)))
      throw new ConflictException({
        message: `${FEATURE_FLAGS[key].label} isn't open to try right now.`,
        code: "feature_not_in_labs",
      })
    const workspaceId = this.ctx.workspaceId
    if (enabled)
      await this.db
        .insert(workspaceFeatureOptins)
        .values({
          workspaceId,
          featureKey: key,
          enabledByUserId: this.ctx.optionalUserId,
        })
        .onConflictDoNothing()
    else
      await this.db
        .delete(workspaceFeatureOptins)
        .where(
          and(
            eq(workspaceFeatureOptins.workspaceId, workspaceId),
            eq(workspaceFeatureOptins.featureKey, key)
          )
        )
    await this.audit.record(enabled ? "feature.labs.on" : "feature.labs.off", {
      resourceType: "feature",
      resourceId: key,
    })
    return this.labs()
  }

  private async inLabs(key: FlagKey): Promise<boolean> {
    const flag: { requires?: Capability } = FEATURE_FLAGS[key]
    if (flag.requires && !this.caps.has(flag.requires)) return false
    const rule = await this.rule(key)
    return rule.stage === "beta" && rule.labs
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
      optIns: await this.optInCount(key),
      updatedAt: updatedAt?.toISOString() ?? null,
    }
  }

  private async optInCount(key: FlagKey): Promise<number> {
    const [row] = await this.db
      .select({ n: count() })
      .from(workspaceFeatureOptins)
      .where(eq(workspaceFeatureOptins.featureKey, key))
    return row?.n ?? 0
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
