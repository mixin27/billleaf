import { GrowingLeaf } from "@workspace/brand/growing-leaf"
import { cn } from "@workspace/ui/lib/utils"

import styles from "./motion.module.css"

const LEVELS = 15
const LEAF = "#22A355"
const GREEN = "#15803D"

/**
 * The leaf in a ring: the ring fills towards the next level, and 15 dots
 * around it count the levels reached. CSS-only motion, so it renders on the
 * server; it stops for reduced motion.
 */
export function LeafMedallion({
  stage,
  level,
  levelName,
  progress,
  size = 200,
  className,
}: {
  stage: number
  level: number
  levelName: string
  progress: number
  size?: number
  className?: string
}) {
  const c = size / 2
  const r = size * 0.37
  const circumference = 2 * Math.PI * r
  const offset = circumference * (1 - progress)
  const leaf = Math.round(size * 0.6)
  return (
    <div
      className={cn("relative shrink-0", className)}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${levelName}, level ${level} of ${LEVELS}`}
    >
      <svg
        viewBox={`0 0 ${size} ${size}`}
        width={size}
        height={size}
        className="absolute inset-0"
        aria-hidden
      >
        <circle
          cx={c}
          cy={c}
          r={r}
          fill="none"
          className="stroke-border"
          strokeWidth={size * 0.05}
        />
        {Array.from({ length: LEVELS }, (_, i) => {
          const a = -Math.PI / 2 + (i / LEVELS) * Math.PI * 2
          const d = r + size * 0.075
          return (
            <circle
              key={i}
              cx={c + d * Math.cos(a)}
              cy={c + d * Math.sin(a)}
              r={size * 0.013}
              fill={i < level ? LEAF : "currentColor"}
              className={i < level ? undefined : "text-border"}
            />
          )
        })}
        <circle
          cx={c}
          cy={c}
          r={r}
          fill="none"
          stroke={LEAF}
          strokeWidth={size * 0.05}
          strokeLinecap="round"
          transform={`rotate(-90 ${c} ${c})`}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={styles.ring}
          style={
            {
              "--ring-from": circumference,
              "--ring-to": offset,
            } as React.CSSProperties
          }
        />
      </svg>
      <div
        className={cn("absolute", styles.leaf)}
        style={{ left: c - leaf / 2, top: c - leaf / 2 - size * 0.03 }}
      >
        <GrowingLeaf stage={stage} size={leaf} title="" aria-hidden />
      </div>
      <span
        className="absolute bottom-1 left-1/2 -translate-x-1/2 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-white"
        style={{ background: GREEN }}
      >
        {levelName}
      </span>
    </div>
  )
}
