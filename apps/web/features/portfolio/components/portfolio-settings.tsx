"use client"

import {
  type Portfolio,
  type PortfolioBlock,
  type PortfolioBlockKey,
  portfolioHandleSchema,
  type PortfolioSnapshot,
  SHOWCASE_BLOCKS,
} from "@workspace/contracts"
import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import { Checkbox } from "@workspace/ui/components/checkbox"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { Textarea } from "@workspace/ui/components/textarea"
import Link from "next/link"
import * as React from "react"
import { toast } from "sonner"

import { FormSection } from "@/components/form/field"
import { usePermissions } from "@/components/permissions/can"
import { useWorkspaceProfile, useWorkspaceStore } from "@/features/workspace"
import { errorMessage } from "@/lib/api"
import { docsUrl } from "@/lib/docs"
import { env } from "@/lib/env"

import {
  useHandleCheck,
  usePortfolio,
  usePublishPortfolio,
  useRefreshPortfolio,
  useUpdatePortfolio,
} from "../api/queries"
import { moved, OrderButtons } from "./order-buttons"
import { tierCount } from "../public"
import { AnalyticsSection } from "./analytics-section"
import { BadgeShelf } from "./badge-shelf"
import { HireSection, TestimonialsSection } from "./feedback-sections"
import { LeafMedallion } from "./leaf-medallion"
import { RankingSection } from "./ranking-section"
import { ServicesEditor } from "./services-editor"
import { ShareCard } from "./share-card"
import { WorkEditor } from "./work-editor"

export const BLOCK_LABELS: Record<PortfolioBlockKey, string> = {
  profile: "Profile",
  services: "Services",
  work: "Selected work",
  stats: "Stats",
  leaf: "Your leaf and badges",
  testimonials: "What clients say",
}

/** billleaf.com/p/<handle> */
export function portfolioUrl(handle: string) {
  return `${env.NEXT_PUBLIC_APP_URL}/p/${handle}`
}

/** Settings → Portfolio: the workspace's public page. */
export function PortfolioSettings() {
  const portfolio = usePortfolio()
  const profile = useWorkspaceProfile()
  const { can } = usePermissions()
  const canManage = can("portfolio.manage")

  if (portfolio.isPending) return <Skeleton className="h-96 w-full" />
  if (portfolio.error)
    return <p className="text-sm text-destructive">{portfolio.error.message}</p>
  const p = portfolio.data

  return (
    <div className="flex flex-col gap-8">
      <p className="max-w-2xl text-sm text-muted-foreground">
        A public page for your business, to share with people who might hire
        you. It never shows money, invoices or client details, only what you add
        here and rounded stats.{" "}
        <a
          className="underline"
          href={docsUrl("/docs/getting-started/portfolio")}
          target="_blank"
          rel="noreferrer"
        >
          What’s shown
        </a>
      </p>
      <AddressSection portfolio={p} canManage={canManage} />
      <AnalyticsSection published={p.settings.published} />
      <HireSection portfolio={p} canManage={canManage} />
      <ProfileSection
        key={JSON.stringify([
          p.settings.tagline,
          p.settings.about,
          p.settings.location,
          p.settings.languages,
          p.settings.website,
        ])}
        portfolio={p}
        canManage={canManage}
        name={profile.data?.name}
        logoUrl={profile.data?.logoUrl ?? null}
      />
      <FormSection
        title="Services"
        description="What you offer, with an optional starting price."
      >
        <div className="sm:col-span-2">
          <ServicesEditor
            services={p.services}
            canManage={canManage}
            defaultCurrency={profile.data?.defaultCurrency ?? "USD"}
          />
        </div>
      </FormSection>
      <FormSection
        title="Selected work"
        description="A few pieces of work you’re proud of."
      >
        <div className="flex flex-col gap-3 sm:col-span-2">
          {!p.showcase ? <ProHint what="Selected work is shown" /> : null}
          <WorkEditor work={p.work} canManage={canManage} />
        </div>
      </FormSection>
      <TestimonialsSection canManage={canManage} showcase={p.showcase} />
      <BlocksSection
        key={JSON.stringify(p.settings.blocks)}
        portfolio={p}
        canManage={canManage}
      />
      <RankingSection portfolio={p} canManage={canManage} />
      <LeafSection
        snapshot={p.snapshot}
        canManage={canManage}
        name={profile.data?.name ?? ""}
        handle={p.settings.handle}
        published={p.settings.published}
        recap={p.recap}
      />
    </div>
  )
}

function ProHint({ what }: { what: string }) {
  const slug = useWorkspaceStore((s) => s.workspace?.slug)
  return (
    <p className="rounded-lg border border-dashed p-3 text-sm">
      {what} on the Pro and Team plans.{" "}
      <Link className="underline" href={`/${slug}/settings/billing`}>
        See plans
      </Link>
    </p>
  )
}

// ── Address and publishing ────────────────────────────────────────────────

function AddressSection({
  portfolio,
  canManage,
}: {
  portfolio: Portfolio
  canManage: boolean
}) {
  const { settings } = portfolio
  const [handle, setHandle] = React.useState(settings.handle ?? "")
  const [debounced, setDebounced] = React.useState(handle)
  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(handle), 400)
    return () => clearTimeout(t)
  }, [handle])
  React.useEffect(() => setHandle(settings.handle ?? ""), [settings.handle])

  const changed = handle !== (settings.handle ?? "")
  const valid = portfolioHandleSchema.safeParse(handle)
  const check = useHandleCheck(
    debounced,
    canManage && changed && debounced === handle && valid.success
  )
  const update = useUpdatePortfolio()
  const publish = usePublishPortfolio()

  const status = !changed
    ? null
    : !valid.success
      ? (valid.error.issues[0]?.message ?? "Not a valid address")
      : check.isFetching || debounced !== handle
        ? "Checking…"
        : check.data?.available
          ? "Available"
          : (check.data?.reason ?? null)

  const saveHandle = () =>
    update.mutate(
      { handle },
      {
        onSuccess: () => toast.success("Address saved"),
        onError: (e) => toast.error(errorMessage(e)),
      }
    )

  const url = settings.handle ? portfolioUrl(settings.handle) : null
  const copy = async () => {
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      toast.success("Link copied")
    } catch {
      toast.error("Couldn’t copy the link")
    }
  }

  return (
    <FormSection
      title="Your page"
      description="Nothing is public until you publish. Changes and unpublishing show on the page within a minute."
    >
      <div className="flex flex-col gap-1.5 sm:col-span-2">
        <Label htmlFor="pf-handle">Address</Label>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">
            {env.NEXT_PUBLIC_APP_URL.replace(/^https?:\/\//, "")}/p/
          </span>
          <Input
            id="pf-handle"
            className="w-56"
            value={handle}
            disabled={!canManage}
            maxLength={30}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setHandle(e.target.value.toLowerCase().trim())}
          />
          {changed && canManage ? (
            <Button
              size="sm"
              disabled={
                !valid.success ||
                !check.data?.available ||
                debounced !== handle ||
                update.isPending
              }
              onClick={saveHandle}
            >
              Save address
            </Button>
          ) : null}
        </div>
        <p
          className={
            status && status !== "Available" && status !== "Checking…"
              ? "text-xs text-destructive"
              : "text-xs text-muted-foreground"
          }
          aria-live="polite"
        >
          {status ??
            "Lowercase letters, numbers and dashes. Changing it breaks links you’ve shared."}
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:col-span-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={settings.published ? "default" : "secondary"}>
            {settings.published ? "Published" : "Not published"}
          </Badge>
          {canManage ? (
            <Button
              size="sm"
              variant={settings.published ? "outline" : "default"}
              disabled={!settings.handle || changed || publish.isPending}
              onClick={() =>
                publish.mutate(!settings.published, {
                  onSuccess: () =>
                    toast.success(
                      settings.published
                        ? "Your page is no longer public"
                        : "Your page is public"
                    ),
                  onError: (e) => toast.error(errorMessage(e)),
                })
              }
            >
              {settings.published ? "Unpublish" : "Publish"}
            </Button>
          ) : null}
          {url && settings.published ? (
            <>
              <Button
                size="sm"
                variant="outline"
                nativeButton={false}
                render={<a href={url} target="_blank" rel="noreferrer" />}
              >
                View page
              </Button>
              <Button size="sm" variant="outline" onClick={copy}>
                Copy link
              </Button>
            </>
          ) : null}
        </div>
        {url && settings.published ? (
          <p className="text-xs break-all text-muted-foreground">{url}</p>
        ) : null}
      </div>
    </FormSection>
  )
}

// ── Profile ───────────────────────────────────────────────────────────────

function ProfileSection({
  portfolio,
  canManage,
  name,
  logoUrl,
}: {
  portfolio: Portfolio
  canManage: boolean
  name: string | undefined
  logoUrl: string | null
}) {
  const s = portfolio.settings
  const slug = useWorkspaceStore((x) => x.workspace?.slug)
  const update = useUpdatePortfolio()
  const [v, setV] = React.useState({
    tagline: s.tagline ?? "",
    about: s.about ?? "",
    location: s.location ?? "",
    languages: s.languages.join(", "),
    website: s.website ?? "",
  })
  const set = (patch: Partial<typeof v>) => setV((p) => ({ ...p, ...patch }))

  const websiteError =
    v.website.trim() && !/^https?:\/\/\S+\.\S+/.test(v.website.trim())
      ? "Start with https://"
      : undefined

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    if (websiteError) return
    update.mutate(
      {
        tagline: v.tagline.trim() || null,
        about: v.about.trim() || null,
        location: v.location.trim() || null,
        languages: [
          ...new Set(
            v.languages
              .split(",")
              .map((l) => l.trim())
              .filter(Boolean)
          ),
        ].slice(0, 10),
        website: v.website.trim() || null,
      },
      {
        onSuccess: () => toast.success("Profile saved"),
        onError: (err) => toast.error(errorMessage(err)),
      }
    )
  }

  return (
    <form onSubmit={save}>
      <FormSection
        title="Profile"
        description="Who you are. Your business name and logo come from General settings."
      >
        <div className="flex items-center gap-3 sm:col-span-2">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoUrl}
              alt=""
              className="size-12 rounded-md border object-contain"
            />
          ) : null}
          <div className="text-sm">
            <p className="font-medium">{name ?? "—"}</p>
            <Link
              className="text-xs text-muted-foreground underline"
              href={`/${slug}/settings/general`}
            >
              Change name or logo
            </Link>
          </div>
        </div>
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <Label htmlFor="pf-tagline">Tagline</Label>
          <Input
            id="pf-tagline"
            value={v.tagline}
            maxLength={120}
            disabled={!canManage}
            placeholder="Brand and web design for small shops"
            onChange={(e) => set({ tagline: e.target.value })}
          />
        </div>
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <Label htmlFor="pf-about">About</Label>
          <Textarea
            id="pf-about"
            value={v.about}
            maxLength={600}
            rows={5}
            disabled={!canManage}
            onChange={(e) => set({ about: e.target.value })}
          />
          <p className="text-xs text-muted-foreground">{v.about.length}/600</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pf-location">Location</Label>
          <Input
            id="pf-location"
            value={v.location}
            maxLength={100}
            disabled={!canManage}
            placeholder="Yangon, Myanmar"
            onChange={(e) => set({ location: e.target.value })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pf-languages">Languages</Label>
          <Input
            id="pf-languages"
            value={v.languages}
            disabled={!canManage}
            placeholder="English, Burmese"
            onChange={(e) => set({ languages: e.target.value })}
          />
          <p className="text-xs text-muted-foreground">Separated by commas.</p>
        </div>
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <Label htmlFor="pf-website">Website</Label>
          <Input
            id="pf-website"
            type="url"
            value={v.website}
            maxLength={300}
            disabled={!canManage}
            placeholder="https://"
            aria-invalid={Boolean(websiteError)}
            onChange={(e) => set({ website: e.target.value })}
          />
          {websiteError ? (
            <p className="text-xs text-destructive">{websiteError}</p>
          ) : null}
        </div>
        {canManage ? (
          <div className="sm:col-span-2">
            <Button type="submit" disabled={update.isPending}>
              {update.isPending ? "Saving…" : "Save profile"}
            </Button>
          </div>
        ) : null}
      </FormSection>
    </form>
  )
}

// ── Blocks ────────────────────────────────────────────────────────────────

function BlocksSection({
  portfolio,
  canManage,
}: {
  portfolio: Portfolio
  canManage: boolean
}) {
  const { showcase } = portfolio
  const update = useUpdatePortfolio()
  const [blocks, setBlocks] = React.useState<PortfolioBlock[]>(
    portfolio.settings.blocks
  )
  const dirty =
    JSON.stringify(blocks) !== JSON.stringify(portfolio.settings.blocks)

  return (
    <FormSection
      title="Page layout"
      description={
        showcase
          ? "Turn blocks on or off and set their order."
          : "Turn blocks on or off. Selected work, stats and the order are on Pro and Team."
      }
    >
      <ul className="flex flex-col divide-y rounded-lg border text-sm sm:col-span-2">
        {blocks.map((b, i) => {
          const locked = !showcase && SHOWCASE_BLOCKS.includes(b.key)
          return (
            <li key={b.key} className="flex items-center gap-2 p-3">
              <Label className="flex flex-1 items-center gap-2 font-normal">
                <Checkbox
                  checked={b.enabled}
                  disabled={!canManage}
                  onCheckedChange={(v) =>
                    setBlocks(
                      blocks.map((x) =>
                        x.key === b.key ? { ...x, enabled: Boolean(v) } : x
                      )
                    )
                  }
                />
                {BLOCK_LABELS[b.key]}
                {locked ? (
                  <Badge variant="outline" className="ml-1">
                    Pro
                  </Badge>
                ) : null}
              </Label>
              {canManage && showcase ? (
                <OrderButtons
                  index={i}
                  count={blocks.length}
                  label={BLOCK_LABELS[b.key]}
                  onMove={(from, to) => setBlocks(moved(blocks, from, to))}
                />
              ) : null}
            </li>
          )
        })}
      </ul>
      {canManage ? (
        <div className="sm:col-span-2">
          <Button
            disabled={!dirty || update.isPending}
            onClick={() =>
              update.mutate(
                { blocks },
                {
                  onSuccess: () => toast.success("Layout saved"),
                  onError: (e) => toast.error(errorMessage(e)),
                }
              )
            }
          >
            Save layout
          </Button>
        </div>
      ) : null}
    </FormSection>
  )
}

// ── The leaf ──────────────────────────────────────────────────────────────

function LeafSection({
  snapshot,
  canManage,
  name,
  handle,
  published,
  recap,
}: {
  snapshot: PortfolioSnapshot | null
  canManage: boolean
  name: string
  handle: string | null
  published: boolean
  recap: Portfolio["recap"]
}) {
  const refresh = useRefreshPortfolio()
  const card = handle ? `${portfolioUrl(handle)}/opengraph-image` : null
  return (
    <FormSection
      title="Your leaf"
      description="Grows as you get paid, win clients and track time. Updated every day."
    >
      <div className="flex flex-col gap-6 sm:col-span-2">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          {snapshot ? (
            <LeafMedallion
              stage={snapshot.stage}
              level={snapshot.level}
              levelName={snapshot.levelName}
              progress={snapshot.progress}
              size={168}
            />
          ) : null}
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            {snapshot ? (
              <>
                <p className="text-sm">
                  <span className="font-medium">{snapshot.levelName}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · level {snapshot.level} of 15 ·{" "}
                    {tierCount(snapshot.badges)}
                  </span>
                </p>
                {snapshot.nextGoal ? (
                  <p className="text-sm text-muted-foreground">
                    Next goal: {snapshot.nextGoal}
                  </p>
                ) : null}
                <p className="text-xs text-muted-foreground">
                  Last updated {new Date(snapshot.computedAt).toLocaleString()}
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Your leaf appears when you publish, or refresh it now.
              </p>
            )}
            {canManage ? (
              <Button
                size="sm"
                variant="outline"
                className="self-start"
                disabled={refresh.isPending}
                onClick={() =>
                  refresh.mutate(undefined, {
                    onSuccess: () => toast.success("Leaf updated"),
                    onError: (e) => toast.error(errorMessage(e)),
                  })
                }
              >
                {refresh.isPending ? "Updating…" : "Refresh now"}
              </Button>
            ) : null}
          </div>
        </div>
        {snapshot ? (
          <BadgeShelf
            badges={snapshot.badges}
            scope={`settings:${handle ?? ""}`}
            size={52}
          />
        ) : null}
        {snapshot && published && card ? (
          <div className="flex flex-col gap-4 rounded-xl border p-4 sm:flex-row sm:items-center">
            <ShareCard leaf={snapshot} name={name} />
            <div className="flex flex-col gap-2 text-sm">
              <p className="font-medium">Your share card</p>
              <p className="text-muted-foreground">
                Links to your page show this card. Its frame gets rarer as your
                leaf grows, from Common to Legendary.
              </p>
              <Button
                size="sm"
                variant="outline"
                className="self-start"
                nativeButton={false}
                render={<a href={card} download={`${handle}-card.png`} />}
              >
                Download card
              </Button>
            </div>
          </div>
        ) : null}
        {recap && published && handle ? (
          <div className="flex flex-col gap-4 rounded-xl border p-4 sm:flex-row sm:items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`${portfolioUrl(handle)}/recap-image`}
              alt={`${name}'s ${recap.year} on Billleaf`}
              width={160}
              height={200}
              className="w-40 rounded-lg border"
            />
            <div className="flex flex-col gap-2 text-sm">
              <p className="font-medium">Your {recap.year} recap</p>
              <p className="text-muted-foreground">
                On your page until the end of January, and in an email on 1
                January. {recap.startLevelName} to {recap.endLevelName}
                {recap.tiers.length
                  ? `, ${recap.tiers.length} ${recap.tiers.length === 1 ? "badge" : "badges"} levelled up`
                  : ""}
                .
              </p>
              <Button
                size="sm"
                variant="outline"
                className="self-start"
                nativeButton={false}
                render={
                  <a
                    href={`${portfolioUrl(handle)}/recap-image`}
                    download={`${handle}-${recap.year}.png`}
                  />
                }
              >
                Download recap
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </FormSection>
  )
}
