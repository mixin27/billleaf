import type * as React from "react"

/**
 * The portfolio's badge tiers (Bronze to Diamond): each tier is a
 * different shape, not only a different colour, so tiers read apart at a
 * glance and without colour. Plain SVG with colours as attributes, built by
 * a function, because next/og only accepts intrinsic elements inside <svg>.
 */

export type TierColors = {
  /** Shape fill. */
  fill: string
  /** Rim and outline. */
  rim: string
  /** Text and icons on the fill. */
  ink: string
}

/** Index 0 is Bronze, 4 Diamond. Fixed colours: the badge is an object. */
export const TIER_COLORS: readonly TierColors[] = [
  { fill: "#FAECE7", rim: "#993C1D", ink: "#712B13" },
  { fill: "#F1EFE8", rim: "#5F5E5A", ink: "#444441" },
  { fill: "#FAC775", rim: "#854F0B", ink: "#633806" },
  { fill: "#E6F1FB", rim: "#185FA5", ink: "#0C447C" },
  { fill: "#EEEDFE", rim: "#534AB7", ink: "#3C3489" },
]

const pt = (r: number, a: number, cx = 32, cy = 32) =>
  `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`

/** Zig-zag ring: `n` points alternating between radii. */
const ring = (n: number, outer: number, inner: number, start = 0, cy = 32) =>
  Array.from(
    { length: n },
    (_, i) =>
      `${i ? "L" : "M"}${pt(i % 2 ? inner : outer, start + (i / n) * Math.PI * 2, 32, cy)}`
  ).join("") + "Z"

/**
 * The shapes of a tier (1 Bronze to 5 Diamond; 0 is a locked outline),
 * drawn in a 64×64 box. Returns elements, not a component (see above).
 */
export function tierShapes(tier: number): React.ReactElement {
  const c = TIER_COLORS[Math.min(5, Math.max(1, tier)) - 1]!
  switch (tier) {
    case 0:
      return (
        <circle
          cx={32}
          cy={32}
          r={27}
          fill="none"
          stroke="#B4B2A9"
          strokeWidth={2}
          strokeDasharray="5 5"
        />
      )
    case 1:
      return (
        <circle
          cx={32}
          cy={32}
          r={27}
          fill={c.fill}
          stroke={c.rim}
          strokeWidth={4}
        />
      )
    case 2:
      return (
        <g>
          <path d={ring(24, 30, 26)} fill={c.rim} />
          <circle cx={32} cy={32} r={22} fill={c.fill} />
        </g>
      )
    case 3:
      return (
        <path
          d="M32 3 L57 11 L55 34 C53 47 43 56 32 61 C21 56 11 47 9 34 L7 11Z"
          fill={c.fill}
          stroke={c.rim}
          strokeWidth={4}
          strokeLinejoin="round"
        />
      )
    case 4:
      return (
        <path
          d={ring(10, 30, 16, -Math.PI / 2, 33)}
          fill={c.fill}
          stroke={c.rim}
          strokeWidth={3.5}
          strokeLinejoin="round"
        />
      )
    default:
      return (
        <g>
          <path
            d="M18 6 H46 L60 24 L32 60 L4 24Z"
            fill={c.fill}
            stroke={c.rim}
            strokeWidth={3.5}
            strokeLinejoin="round"
          />
          <path
            d="M4 24 H60 M18 6 L24 24 L32 60 L40 24 L46 6"
            fill="none"
            stroke={c.rim}
            strokeWidth={1.5}
            strokeOpacity={0.6}
          />
        </g>
      )
  }
}

/** Where the icon sits in each shape (the shield and gem sit higher). */
export const TIER_ICON_Y = [32, 32, 32, 30, 34, 24] as const

/**
 * A tier's badge shape as an <svg>. For an icon on top, wrap it in a
 * relatively positioned box and centre the icon over it.
 */
export function TierShape({
  tier,
  size = 64,
  ...props
}: { tier: number; size?: number } & Omit<
  React.SVGProps<SVGSVGElement>,
  "width" | "height" | "viewBox"
>) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden {...props}>
      {tierShapes(tier)}
    </svg>
  )
}
