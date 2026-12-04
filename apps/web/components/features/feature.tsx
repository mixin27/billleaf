"use client"

import {
  type FeatureState,
  type FlagKey,
  isFeatureOn,
} from "@workspace/contracts"
import { Badge } from "@workspace/ui/components/badge"

import { useMe } from "@/features/workspace"

/**
 * Is a feature flag on for this workspace (ADR-0030)? Cosmetic only — the
 * API enforces flags. `beta` counts as on (show <BetaBadge />).
 */
export function useFeature(key: FlagKey): {
  state: FeatureState
  on: boolean
  beta: boolean
  isLoading: boolean
} {
  const me = useMe()
  const state = me.data?.features[key] ?? "hidden"
  return {
    state,
    on: isFeatureOn(state),
    beta: state === "beta",
    isLoading: me.isPending,
  }
}

/** Shows `children` only while the flag is on (beta included). */
export function Feature({
  name,
  children,
  fallback = null,
}: {
  name: FlagKey
  children: React.ReactNode
  fallback?: React.ReactNode
}) {
  return <>{useFeature(name).on ? children : fallback}</>
}

export function BetaBadge({ className }: { className?: string }) {
  return (
    <Badge variant="outline" className={className}>
      Beta
    </Badge>
  )
}
