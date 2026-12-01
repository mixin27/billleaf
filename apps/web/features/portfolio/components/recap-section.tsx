import { ArrowRight01Icon, Download01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { GrowingLeaf } from "@workspace/brand/growing-leaf"
import { TIER_COLORS, TierShape } from "@workspace/brand/tier-badge"
import type { PortfolioRecap } from "@workspace/contracts"
import { cn } from "@workspace/ui/lib/utils"

import styles from "./motion.module.css"

/**
 * "2026 on Billleaf" (December and January): how far the leaf grew this
 * year, the badge tiers reached, and the year's bands. Links to the share
 * image. Server-rendered; CSS-only motion.
 */
export function RecapSection({
  recap: r,
  imageUrl,
}: {
  recap: PortfolioRecap
  imageUrl: string
}) {
  const grew = r.endLevel > r.startLevel
  const bands = [
    r.clientsBand ? `${r.clientsBand} clients paid` : null,
    r.hoursBand ? `${r.hoursBand} hours tracked` : null,
    r.rankBand ? `${r.rankBand}${r.category ? ` in ${r.category}` : ""}` : null,
  ].filter((b) => b !== null)
  return (
    <section
      className="flex flex-col gap-5 overflow-hidden rounded-3xl border bg-emerald-950 p-6 text-white sm:p-8"
      aria-labelledby="recap-title"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="recap-title" className="text-2xl font-semibold tracking-tight">
          {r.year} on Billleaf
        </h2>
        <a
          href={imageUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-sm hover:bg-white/20"
        >
          <HugeiconsIcon icon={Download01Icon} size={16} aria-hidden />
          Share this year
        </a>
      </div>

      <div className="flex items-end justify-center gap-4 sm:justify-start">
        <figure className="flex flex-col items-center gap-1">
          <div className="rounded-2xl bg-white/5 p-2">
            <GrowingLeaf stage={r.startStage} size={92} title="" aria-hidden />
          </div>
          <figcaption className="text-xs text-white/70">
            {r.startLevelName}
          </figcaption>
        </figure>
        <HugeiconsIcon
          icon={ArrowRight01Icon}
          size={28}
          className="mb-10 text-emerald-300"
          aria-hidden
        />
        <figure className="flex flex-col items-center gap-1">
          <div className={cn("rounded-2xl bg-white/10 p-2", styles.pop)}>
            <GrowingLeaf stage={r.endStage} size={120} title="" aria-hidden />
          </div>
          <figcaption className="text-sm font-medium">
            {r.endLevelName}
          </figcaption>
        </figure>
      </div>
      <p className="text-base text-white/85">
        {grew
          ? `The leaf grew ${r.endLevel - r.startLevel} ${r.endLevel - r.startLevel === 1 ? "level" : "levels"} this year, from ${r.startLevelName} to ${r.endLevelName}.`
          : `The leaf held at ${r.endLevelName} this year.`}
      </p>

      {r.tiers.length ? (
        <ul className="flex flex-wrap gap-3" aria-label="Badges levelled up">
          {r.tiers.map((t, i) => (
            <li
              key={t.key}
              className={cn(
                "flex items-center gap-2 rounded-full bg-white/10 py-1 pr-3 pl-1",
                styles.pop
              )}
              style={{ animationDelay: `${0.2 + i * 0.1}s` }}
            >
              <TierShape tier={t.tier} size={28} />
              <span className="text-sm">
                {t.label}{" "}
                <span
                  className="rounded-full px-1.5 text-xs"
                  style={{
                    background: TIER_COLORS[t.tier - 1]!.fill,
                    color: TIER_COLORS[t.tier - 1]!.ink,
                  }}
                >
                  {t.tierName}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {bands.length ? (
        <ul className="flex flex-wrap gap-2 text-sm">
          {bands.map((b) => (
            <li
              key={b}
              className="rounded-full border border-white/20 px-3 py-1"
            >
              {b}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
