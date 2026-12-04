"use client"

import {
  type AdminFeature,
  FEATURE_REASON_LABELS,
  type FeatureCheck,
  type FlagStage,
  flagStageSchema,
  STAGE_LABELS,
} from "@workspace/contracts"
import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import { Checkbox } from "@workspace/ui/components/checkbox"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { Textarea } from "@workspace/ui/components/textarea"
import * as React from "react"
import { toast } from "sonner"

import { Field } from "@/components/form/field"
import { PageHeader } from "@/components/page-header"
import { errorMessage } from "@/lib/api"
import { formatDate } from "@/lib/format"

import {
  useAdminFeatures,
  useCheckFeature,
  useSaveFeature,
} from "../api/features"

const STAGE_HINTS: Record<FlagStage, string> = {
  off: "No one. Use it to switch the feature off quickly.",
  internal: "Platform admins and the workspaces you allow.",
  beta: "The workspaces you allow, Labs opt-ins and the rollout share (and platform admins), marked Beta.",
  ga: "Every workspace, except the ones you deny.",
}

const slugs = (text: string) =>
  text
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean)

/** Feature flags (ADR-0030): who gets each feature. */
export function AdminFeatures() {
  const features = useAdminFeatures()
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Features"
        description="Switch features on or off, run betas for chosen workspaces, and check why a workspace has a feature or not. Changes reach the apps within a minute."
      />
      {features.isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : features.isError ? (
        <p className="text-sm text-destructive">
          {errorMessage(features.error)}
        </p>
      ) : (
        features.data.items.map((f) => <FeatureCard key={f.key} feature={f} />)
      )}
    </div>
  )
}

function FeatureCard({ feature }: { feature: AdminFeature }) {
  const save = useSaveFeature()
  const [stage, setStage] = React.useState<FlagStage>(feature.rule.stage)
  const [allow, setAllow] = React.useState(
    feature.allow.map((w) => w.slug).join("\n")
  )
  const [deny, setDeny] = React.useState(
    feature.deny.map((w) => w.slug).join("\n")
  )
  const [note, setNote] = React.useState(feature.rule.note ?? "")
  const [rollout, setRollout] = React.useState(
    String(feature.rule.rolloutPercent)
  )
  const [labs, setLabs] = React.useState(feature.rule.labs)
  const [minApp, setMinApp] = React.useState(feature.rule.minAppVersion ?? "")
  const id = (s: string) => `${feature.key}-${s}`

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    save.mutate(
      {
        key: feature.key,
        body: {
          stage,
          allow: slugs(allow),
          deny: slugs(deny),
          rolloutPercent: Math.min(100, Math.max(0, Number(rollout) || 0)),
          labs,
          minAppVersion: minApp.trim() || null,
          note: note.trim() || null,
        },
      },
      {
        onSuccess: () => toast.success(`${feature.label} saved`),
        onError: (err) => toast.error(errorMessage(err)),
      }
    )
  }

  return (
    <Card data-testid={`feature-${feature.key}`}>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>{feature.label}</CardTitle>
          <Badge variant="outline">
            {feature.kind === "ops" ? "Switch" : "Release"}
          </Badge>
          <Badge
            variant={feature.rule.stage === "off" ? "secondary" : "default"}
          >
            {STAGE_LABELS[feature.rule.stage]}
          </Badge>
          {!feature.saved ? (
            <span className="text-xs text-muted-foreground">(default)</span>
          ) : null}
        </div>
        <CardDescription>{feature.description}</CardDescription>
        {feature.setUp === false ? (
          <p className="text-sm text-amber-700 dark:text-amber-400">
            Not set up on this server, so it&apos;s hidden whatever the stage.
            Set {feature.setUpHint} to use it.
          </p>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">
          <Field
            label="Who gets it"
            htmlFor={id("stage")}
            hint={STAGE_HINTS[stage]}
            className="md:col-span-2"
          >
            <Select
              value={stage}
              onValueChange={(v) => setStage(v as FlagStage)}
            >
              <SelectTrigger id={id("stage")} aria-label="Stage">
                <SelectValue>{STAGE_LABELS[stage]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {flagStageSchema.options.map((s) => (
                  <SelectItem key={s} value={s}>
                    {STAGE_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field
            label="Allow (workspace slugs)"
            htmlFor={id("allow")}
            hint="One per line. They get it in Internal and Beta."
          >
            <Textarea
              id={id("allow")}
              rows={3}
              value={allow}
              onChange={(e) => setAllow(e.target.value)}
            />
          </Field>
          <Field
            label="Deny (workspace slugs)"
            htmlFor={id("deny")}
            hint="One per line. They never get it."
          >
            <Textarea
              id={id("deny")}
              rows={3}
              value={deny}
              onChange={(e) => setDeny(e.target.value)}
            />
          </Field>
          <Field
            label="Rollout (%)"
            htmlFor={id("rollout")}
            hint="Beta: this share of all other workspaces gets it. The same workspaces stay in as you raise it."
          >
            <Input
              id={id("rollout")}
              type="number"
              min={0}
              max={100}
              step={5}
              value={rollout}
              onChange={(e) => setRollout(e.target.value)}
            />
          </Field>
          <Field
            label="Minimum app version"
            htmlFor={id("min-app")}
            hint="Older mobile builds never get it. The web always can."
          >
            <Input
              id={id("min-app")}
              value={minApp}
              placeholder="e.g. 1.5.0"
              onChange={(e) => setMinApp(e.target.value)}
            />
          </Field>
          <div className="flex items-start gap-2 md:col-span-2">
            <Checkbox
              id={id("labs")}
              checked={labs}
              onCheckedChange={(v) => setLabs(v === true)}
            />
            <div className="flex flex-col gap-0.5">
              <Label htmlFor={id("labs")}>Open to Labs</Label>
              <span className="text-xs text-muted-foreground">
                Beta: workspace owners can turn it on in Settings → Labs.{" "}
                {feature.optIns === 1
                  ? "1 workspace has."
                  : `${feature.optIns} workspaces have.`}
              </span>
            </div>
          </div>
          <Field label="Note" htmlFor={id("note")} className="md:col-span-2">
            <Input
              id={id("note")}
              value={note}
              maxLength={500}
              placeholder="Why it's set this way"
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
          <div className="flex items-center gap-3 md:col-span-2">
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save"}
            </Button>
            {feature.updatedAt ? (
              <span className="text-xs text-muted-foreground">
                Last changed {formatDate(feature.updatedAt)}
              </span>
            ) : null}
          </div>
        </form>
        <CheckWorkspace feature={feature} />
      </CardContent>
    </Card>
  )
}

function CheckWorkspace({ feature }: { feature: AdminFeature }) {
  const check = useCheckFeature()
  const [slug, setSlug] = React.useState("")
  const [result, setResult] = React.useState<FeatureCheck | null>(null)
  const inputId = `${feature.key}-check`

  return (
    <form
      className="flex flex-col gap-2 border-t pt-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (!slug.trim()) return
        check.mutate(
          { key: feature.key, workspace: slug.trim() },
          {
            onSuccess: setResult,
            onError: (err) => {
              setResult(null)
              toast.error(errorMessage(err))
            },
          }
        )
      }}
    >
      <Field
        label="Check a workspace"
        htmlFor={inputId}
        hint="As an ordinary member sees it, with the saved settings."
      >
        <div className="flex gap-2">
          <Input
            id={inputId}
            value={slug}
            placeholder="workspace-slug"
            onChange={(e) => setSlug(e.target.value)}
          />
          <Button type="submit" variant="secondary" disabled={check.isPending}>
            Check
          </Button>
        </div>
      </Field>
      {result ? (
        <p className="text-sm" data-testid="feature-check">
          <strong>{result.workspace.name}</strong>:{" "}
          {result.state === "hidden"
            ? "doesn't have it"
            : result.state === "locked"
              ? "has it, but their plan doesn't include it"
              : result.state === "beta"
                ? "has it (Beta)"
                : "has it"}
          . {FEATURE_REASON_LABELS[result.reason]}.
        </p>
      ) : null}
    </form>
  )
}
