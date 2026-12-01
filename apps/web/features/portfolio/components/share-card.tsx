"use client"

import { GrowingLeaf } from "@workspace/brand/growing-leaf"
import type { PortfolioLeaf } from "@workspace/contracts"
import { cn } from "@workspace/ui/lib/utils"
import * as React from "react"

import { CARD_RARITY } from "../public"
import styles from "./motion.module.css"

/**
 * The share image's collector card, live: it tilts toward the pointer with
 * a light passing over (still for reduced motion). The image people see in
 * link previews is the same card, drawn by opengraph-image.
 */
export function ShareCard({
  leaf,
  name,
  className,
}: {
  leaf: Pick<PortfolioLeaf, "stage" | "level" | "levelName">
  name: string
  className?: string
}) {
  const ref = React.useRef<HTMLDivElement>(null)
  const rarity = CARD_RARITY[leaf.stage - 1]!

  const tilt = (e: React.PointerEvent) => {
    const el = ref.current
    if (!el || e.pointerType === "touch") return
    const r = el.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width - 0.5
    const y = (e.clientY - r.top) / r.height - 0.5
    el.style.transform = `rotateY(${x * 22}deg) rotateX(${-y * 22}deg)`
  }
  const reset = () => {
    if (ref.current) ref.current.style.transform = ""
  }

  return (
    <div
      className={cn("w-52 [perspective:700px]", className)}
      onPointerMove={tilt}
      onPointerLeave={reset}
    >
      <div
        ref={ref}
        className={cn(
          "relative overflow-hidden rounded-2xl p-2.5",
          styles.tilt
        )}
        style={{ background: rarity.frame }}
        role="img"
        aria-label={`${rarity.name} card: ${name}, ${leaf.levelName}`}
      >
        <span className={styles.shine} />
        <div
          className="mb-1.5 flex justify-between text-[11px]"
          style={{ color: rarity.ink }}
        >
          <span>{rarity.name}</span>
          <span>Lv {leaf.level}</span>
        </div>
        <div className="flex h-36 items-center justify-center rounded-xl bg-white">
          <GrowingLeaf stage={leaf.stage} size={130} title="" aria-hidden />
        </div>
        <p className="mt-2 font-semibold" style={{ color: rarity.ink }}>
          {leaf.levelName}
        </p>
        <p className="truncate text-[11px]" style={{ color: rarity.ink }}>
          {name}
        </p>
        <div className="mt-2 flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <span
              key={n}
              className="h-1.5 flex-1 rounded-full"
              style={{ background: n <= leaf.stage ? rarity.ink : "#FFFFFF" }}
            />
          ))}
        </div>
      </div>
    </div>
  )
}
