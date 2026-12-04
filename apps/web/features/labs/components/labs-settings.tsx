"use client"

import type { LabsFeature } from "@workspace/contracts"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { toast } from "sonner"

import { BetaBadge } from "@/components/features/feature"
import { usePermissions } from "@/components/permissions/can"
import { errorMessage } from "@/lib/api"

import { useLabs, useSetLabs } from "../api/queries"

/** Settings → Labs: try features before everyone gets them. */
export function LabsSettings() {
  const labs = useLabs()
  return (
    <section className="flex max-w-2xl flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">Labs</h2>
        <p className="text-sm text-muted-foreground">
          Try features that are still in beta. They work, but may change, and
          your feedback shapes them. Turning one on affects everyone in this
          workspace; you can turn it off any time.
        </p>
      </div>
      {labs.isPending ? (
        <Skeleton className="h-28 w-full" />
      ) : labs.isError ? (
        <p className="text-sm text-destructive">{errorMessage(labs.error)}</p>
      ) : labs.data.items.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          No betas to try right now. Check back later.
        </p>
      ) : (
        labs.data.items.map((f) => <LabsCard key={f.key} feature={f} />)
      )}
    </section>
  )
}

function LabsCard({ feature }: { feature: LabsFeature }) {
  const set = useSetLabs()
  const { can } = usePermissions()
  const editable = can("workspace.update")
  const toggle = () =>
    set.mutate(
      { key: feature.key, enabled: !feature.enabled },
      {
        onSuccess: () =>
          toast.success(
            feature.enabled
              ? `${feature.label} turned off`
              : `${feature.label} turned on`
          ),
        onError: (err) => toast.error(errorMessage(err)),
      }
    )
  return (
    <Card data-testid={`labs-${feature.key}`}>
      <CardHeader>
        <div className="flex items-center gap-2">
          <CardTitle>{feature.label}</CardTitle>
          <BetaBadge />
        </div>
        <CardDescription>{feature.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-3">
        <Button
          variant={feature.enabled ? "outline" : "default"}
          disabled={!editable || set.isPending}
          onClick={toggle}
        >
          {feature.enabled ? "Turn off" : "Turn on"}
        </Button>
        <span className="text-sm text-muted-foreground">
          {feature.enabled
            ? "On for this workspace."
            : feature.state === "on" || feature.state === "beta"
              ? "Already on for this workspace."
              : editable
                ? "Off."
                : "Off. Ask an owner or admin to turn it on."}
        </span>
      </CardContent>
    </Card>
  )
}
