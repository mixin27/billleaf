# ADR-0030: Feature flags, built in

- **Status:** Accepted
- **Date:** 2026-12-04
- **Deciders:** Founder / lead engineer

## Context

Receipt scanning (ADR-0028) costs money per scan, and we can't pay for the
AI provider yet. It was gated only by an env var (`RECEIPT_SCANNER`), so
we could switch it fully on or fully off, nothing in between. The pricing
page, the billing meter and the help pages still mentioned it while it was off.
We also want to try features with a few workspaces first, switch a
misbehaving feature off in seconds without a deploy, and later roll
features out gradually.

Mature products separate these questions. LaunchDarkly, Unleash and
GitHub's feature previews are examples. **Is it on for you?** is a flag.
**Does your plan include it?** is an entitlement. **May you use it?** is a
permission. Billleaf already has entitlements (`billing/plans.ts`,
`EntitlementsService`) and RBAC. It lacked the first.

## Decision

We build feature flags in-house:

- **Catalog in code** (`packages/contracts/src/features/flags.ts`). Each
  flag has:
  - a label and a description;
  - a kind:
    - **`release`:** deleted from the code once launched;
    - **`ops`:** a permanent switch;
  - a default stage;
  - optionally, the server capability it needs (e.g. `receiptScanner`:
    `RECEIPT_SCANNER` is not `off`);
  - optionally, the plan entitlement checked after it.
- **Stages:**
  - **`off`:** no one.
  - **`internal`:** platform admins, and the workspaces on the allow list.
  - **`beta`:** the allow list and admins. Shown with a Beta badge.
  - **`ga`:** everyone.

  A deny list wins over every stage.

- **Rules** are stored per flag in `platform_settings` (`feature:<key>`).
  They're cached like maintenance mode, by `PlatformSettingsService`: Valkey,
  plus 5 s in memory per process. Platform admins edit them in
  **Admin → Features**, and every change is audited
  (`platform.feature.updated`). A flag with no saved rule uses its
  default stage.
- **One decision function,** `evaluateFeature(key, rule, ctx)` in
  contracts. Checks in order:
  1. Is the server set up? If not, the flag is hidden.
  2. Is the workspace on the deny list?
  3. The stage and its targeting.
  4. The plan: if it doesn't include the feature, `locked`.
  5. A beta stage gives `beta`.

  It returns a state (`on | beta | locked | hidden`) and a reason, in the
  shape of OpenFeature's evaluation details. The admin page's "Check a
  workspace" uses the same function, so it explains real behaviour.

- **Delivery:**
  - `/v1/me` carries `features` for the active workspace.
  - `/v1/public/status` carries the features open to everyone, so the
    pricing page advertises only those.
  - The mobile app sends `x-billleaf-client: ios/1.4.0`, so later rules can
    target app versions.
- **Enforcement:**
  - The API enforces flags: `@RequireFeature("receiptScanning")` answers
    403 `feature_unavailable`.
  - The apps only hide things: `useFeature()` and `<Feature>` on web,
    `useFeature()` on mobile.
- **Plan limits follow their flag.** A limit tied to a flag (`planLimit`)
  is hidden on the pricing and billing pages while the flag is off.

**To add a flag:**

1. Add it to `FEATURE_FLAGS`.
2. Put `@RequireFeature` on its routes.
3. Gate its UI with `useFeature`.
4. Delete it when a release flag reaches `ga`.

## Consequences

- Receipt scanning can be set up on the server and still stay off, or be
  tried with chosen workspaces first. While it's off it leaves no trace in
  the apps or on the pricing page.
- No new service to run or pay for. Flags combine with plans and server
  setup in one place, which a hosted flag service couldn't know about.
- Rules are global per flag, not per environment. Production and local are
  separate databases, so that is enough.
- Every request that asks for flags reads cached settings: Valkey at most
  every 5 s per process per flag.
- Added in a second PR, as part of this decision:
  - **Labs:** a beta can be opened to opt-ins (`labs`). Owners and admins
    (`workspace.update`) turn it on in **Settings → Labs**. Opt-ins are
    stored in `workspace_feature_optins` and audited (`feature.labs.on/off`).
  - **Percentage rollouts:** `rolloutPercent` gives a beta to that share of
    workspaces, chosen by FNV-1a of `key:workspaceId`. A workspace keeps its
    place, so raising the percentage only adds workspaces.
  - **Minimum app version:** `minAppVersion` is compared with the
    `x-billleaf-client` version. Older mobile builds get `hidden` with
    reason `app_too_old`; the web isn't affected.

## Alternatives considered

- **Unleash / Flagsmith / GrowthBook (self-hosted):** one more service and
  database to run on Dokploy. Their targeting doesn't know our plans or
  server setup, so we'd still need our own layer on top.
- **LaunchDarkly or another hosted service:** costs money, the very thing
  this is meant to save, and sends workspace ids to a third party.
- **Env vars per feature:** needs a redeploy for every change and can't
  target workspaces. This was the situation that prompted this ADR.
- **Plan features only:** mixes "is it ready?" with "did they pay?". A
  feature that's broken or unaffordable would need a plan change.
