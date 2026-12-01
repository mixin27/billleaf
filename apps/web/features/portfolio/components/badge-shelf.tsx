"use client"

import {
  BirthdayCakeIcon,
  CalendarCheckIn01Icon,
  Clock01Icon,
  Comment01Icon,
  FireIcon,
  Invoice01Icon,
  LockIcon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { TIER_COLORS, TierShape } from "@workspace/brand/tier-badge"
import {
  nextTierOf,
  PORTFOLIO_BADGE_KEYS,
  PORTFOLIO_BADGES,
  type PortfolioBadge,
  type PortfolioBadgeKey,
} from "@workspace/contracts"
import { cn } from "@workspace/ui/lib/utils"
import * as React from "react"

import styles from "./motion.module.css"

export const BADGE_ICONS: Record<PortfolioBadgeKey, typeof UserGroupIcon> = {
  clients: UserGroupIcon,
  hours: Clock01Icon,
  invoices: Invoice01Icon,
  onTime: CalendarCheckIn01Icon,
  streak: FireIcon,
  years: BirthdayCakeIcon,
  kindWords: Comment01Icon,
}

/** Remembered per page in this browser, to celebrate new tiers once. */
function seenKey(scope: string) {
  return `billleaf:portfolio-tiers:${scope}`
}

function readSeen(scope: string): Record<string, number> | null {
  try {
    const raw = localStorage.getItem(seenKey(scope))
    return raw ? (JSON.parse(raw) as Record<string, number>) : null
  } catch {
    return null
  }
}

function writeSeen(scope: string, tiers: Record<string, number>) {
  try {
    localStorage.setItem(seenKey(scope), JSON.stringify(tiers))
  } catch {
    // Private mode or storage off: no celebration memory, nothing else.
  }
}

/**
 * Every badge, at its tier or locked: they pop in one after another, wobble
 * on hover, and flip with a burst when they've reached a new tier since
 * this browser last saw the page (or when tapped).
 */
export function BadgeShelf({
  badges,
  scope,
  size = 60,
}: {
  badges: readonly PortfolioBadge[]
  /** What the celebration memory is per (the page's handle). */
  scope: string
  size?: number
}) {
  const byKey = new Map(badges.map((b) => [b.key, b]))
  const [celebrate, setCelebrate] = React.useState<Record<string, number>>({})

  React.useEffect(() => {
    const now = Object.fromEntries(badges.map((b) => [b.key, b.tier]))
    const seen = readSeen(scope)
    // First visit: just remember (no fireworks for everything at once).
    if (seen) {
      const up = Object.fromEntries(
        badges
          .filter((b) => b.tier > (seen[b.key] ?? 0))
          .map((b, i) => [b.key, i])
      )
      if (Object.keys(up).length) setCelebrate(up)
    }
    writeSeen(scope, now)
  }, [badges, scope])

  return (
    <ul
      className="grid grid-cols-4 gap-x-2 gap-y-5 sm:grid-cols-7"
      aria-label="Badges"
    >
      {PORTFOLIO_BADGE_KEYS.map((key, i) => (
        <BadgeItem
          key={key}
          badgeKey={key}
          badge={byKey.get(key)}
          index={i}
          size={size}
          celebrateAt={celebrate[key]}
        />
      ))}
    </ul>
  )
}

function BadgeItem({
  badgeKey,
  badge,
  index,
  size,
  celebrateAt,
}: {
  badgeKey: PortfolioBadgeKey
  badge: PortfolioBadge | undefined
  index: number
  size: number
  /** Set when this badge reached a new tier: its turn in the celebration. */
  celebrateAt: number | undefined
}) {
  const shapeRef = React.useRef<HTMLDivElement>(null)
  const [bursts, setBursts] = React.useState(0)
  const tier = badge?.tier ?? 0
  const label = PORTFOLIO_BADGES[badgeKey].label
  const next = badge ? badge.next : nextTierOf(badgeKey, 0)
  const colors = tier ? TIER_COLORS[tier - 1]! : null

  const play = React.useCallback(() => {
    const el = shapeRef.current
    if (!el || !tier) return
    el.classList.remove(styles.flip!)
    void el.offsetWidth
    el.classList.add(styles.flip!)
    window.setTimeout(() => setBursts((n) => n + 1), 300)
  }, [tier])

  React.useEffect(() => {
    if (celebrateAt === undefined) return
    const t = window.setTimeout(play, 900 + celebrateAt * 250)
    return () => window.clearTimeout(t)
  }, [celebrateAt, play])

  const said = badge
    ? `${label}, ${badge.tierName}.${next ? ` Next: ${next.label}.` : " Top tier."}`
    : `${label}, not started.${next ? ` First: ${next.label}.` : ""}`

  return (
    <li
      className={cn(
        "flex flex-col items-center gap-1.5 text-center",
        styles.pop,
        tier && styles.earned
      )}
      style={{ animationDelay: `${0.4 + index * 0.1}s` }}
    >
      <button
        type="button"
        onClick={play}
        title={next ? `Next: ${next.label}` : "Top tier"}
        aria-label={said}
        className="relative rounded-full outline-offset-4"
        style={{ width: size, height: size }}
      >
        <div ref={shapeRef} className={cn("relative size-full", styles.shape)}>
          <TierShape tier={tier} size={size} />
          <span
            className="absolute inset-0 flex items-center justify-center"
            style={{
              color: colors?.ink,
              // The gem and the shield carry their icon a little higher.
              marginTop:
                tier === 5 ? -size * 0.12 : tier === 3 ? -size * 0.04 : 0,
            }}
          >
            <HugeiconsIcon
              icon={tier ? BADGE_ICONS[badgeKey] : LockIcon}
              size={Math.round(size * 0.36)}
              className={tier ? undefined : "text-muted-foreground"}
            />
          </span>
          {tier === 5 ? (
            <svg
              viewBox="0 0 64 64"
              width={size}
              height={size}
              className="absolute inset-0"
              aria-hidden
            >
              <path
                className={styles.sparkle}
                d="M48 10 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2Z"
                fill="#ffffff"
              />
            </svg>
          ) : null}
          {Array.from({ length: bursts ? 10 : 0 }, (_, d) => {
            const a = (d / 10) * Math.PI * 2
            return (
              <span
                key={`${bursts}-${d}`}
                className={styles.dot}
                style={
                  {
                    background: d % 2 ? colors?.rim : "#22A355",
                    "--dx": `${Math.round(Math.cos(a) * size * 0.7)}px`,
                    "--dy": `${Math.round(Math.sin(a) * size * 0.7)}px`,
                  } as React.CSSProperties
                }
              />
            )
          })}
        </div>
      </button>
      <span
        className={cn(
          "text-xs leading-tight",
          !tier && "text-muted-foreground"
        )}
      >
        {label}
      </span>
      <span
        className={cn(
          "rounded-full px-2 py-px text-[11px]",
          !colors && "bg-muted"
        )}
        style={
          colors ? { background: colors.fill, color: colors.ink } : undefined
        }
      >
        {badge ? (
          badge.tierName
        ) : (
          <span className="text-muted-foreground">Locked</span>
        )}
      </span>
    </li>
  )
}
