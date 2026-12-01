import type * as React from "react"

import { BRAND_GREEN, BRAND_LEAF } from "./logo"

/**
 * The Billleaf mark growing with a business (the public portfolio,
 * docs/product/portfolio.md): seed, sprout, leaf (the mark itself), branch
 * and tree. Plain shapes with colours as attributes, so it also renders in
 * Open Graph images (next/og supports a subset of SVG and no CSS).
 */

const SEED = "#9A6B3E"
const GROUND = "#CFE7D6"

/**
 * Shapes are built by plain functions, not components: next/og only
 * accepts intrinsic elements inside <svg>.
 *
 * The mark's paths (the large cut in logo.tsx), drawn in its 8–128 box. */
function mark() {
  return (
    <g>
      <path
        d="M40 132 C40 104 44 84 54 66 C66 46 88 40 98 54 C106 66 98 80 86 80 C76 80 72 70 78 64"
        fill="none"
        stroke={BRAND_GREEN}
        strokeWidth={7}
        strokeLinecap="round"
      />
      <path
        d="M50 74 C34 68 22 54 22 38 C22 30 26 26 32 26 C46 34 52 52 50 74Z"
        fill={BRAND_LEAF}
      />
      <path
        d="M49 70 C46 58 40 46 31 33"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth={1.8}
        strokeLinecap="round"
      />
      <path
        d="M42 106 C56 113 80 114 98 104 C106 99 111 92 112 87 C92 84 66 89 51 99 C47 101 44 103 42 106Z"
        fill={BRAND_GREEN}
      />
      <path
        d="M45 105 C62 101 84 95 107 89"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth={1.8}
        strokeLinecap="round"
      />
    </g>
  )
}

/** One leaf pointing up from (0, 0), for the tree's crown. */
const CROWN_LEAF = "M0 0 C-11 -12 -13 -30 0 -44 C13 -30 11 -12 0 0Z"

/** The drawing for stage `n` (1–5). */
function shapes(n: number) {
  switch (n) {
    case 1:
      return (
        <g>
          <ellipse cx={80} cy={138} rx={15} ry={9} fill={SEED} />
          <path
            d="M80 130 C80 121 83 115 89 112"
            fill="none"
            stroke={BRAND_GREEN}
            strokeWidth={5}
            strokeLinecap="round"
          />
          <path
            d="M88 113 C93 106 101 105 106 109 C101 116 93 117 88 113Z"
            fill={BRAND_LEAF}
          />
        </g>
      )
    case 2:
      return (
        <g>
          <path
            d="M80 144 C80 126 82 113 88 104"
            fill="none"
            stroke={BRAND_GREEN}
            strokeWidth={6}
            strokeLinecap="round"
          />
          <path
            d="M86 106 C73 102 64 91 64 80 C64 75 67 72 71 72 C81 79 87 91 86 106Z"
            fill={BRAND_LEAF}
          />
          <path
            d="M82 124 C91 129 105 129 114 122 C105 115 91 117 82 124Z"
            fill={BRAND_GREEN}
          />
        </g>
      )
    case 3:
      return <g transform="translate(16 10)">{mark()}</g>
    case 4:
      return (
        <g transform="translate(22 10)">
          {mark()}
          <path
            d="M41 116 C32 112 24 104 19 94"
            fill="none"
            stroke={BRAND_GREEN}
            strokeWidth={5}
            strokeLinecap="round"
          />
          <path
            d="M20 96 C9 89 5 75 10 63 C20 69 24 83 20 96Z"
            fill={BRAND_LEAF}
          />
        </g>
      )
    default:
      return (
        <g>
          <path
            d="M80 146 C79 128 77 112 80 94"
            fill="none"
            stroke={BRAND_GREEN}
            strokeWidth={9}
            strokeLinecap="round"
          />
          {[-80, -52, -24, 4, 32, 60, 86].map((angle, i) => (
            <path
              key={angle}
              d={CROWN_LEAF}
              transform={`translate(80 ${i % 2 ? 86 : 92}) rotate(${angle}) scale(${i === 3 ? 1.35 : 1.1})`}
              fill={i % 2 ? BRAND_GREEN : BRAND_LEAF}
            />
          ))}
        </g>
      )
  }
}

/**
 * The leaf at a growth `stage`: 1 seed, 2 sprout, 3 leaf, 4 branch, 5 tree.
 */
export function GrowingLeaf({
  stage,
  size = 120,
  title,
  ...props
}: {
  stage: number
  size?: number
  /** Read out instead of the default ("Billleaf leaf, stage …"). */
  title?: string
} & Omit<React.SVGProps<SVGSVGElement>, "width" | "height" | "viewBox">) {
  const s = Math.min(5, Math.max(1, Math.round(stage)))
  const names = ["seed", "sprout", "leaf", "branch", "tree"]
  const label = title ?? `Billleaf leaf, grown to a ${names[s - 1]}`
  return (
    <svg
      viewBox="0 0 160 160"
      width={size}
      height={size}
      role="img"
      aria-label={label}
      {...props}
    >
      <path
        d="M30 148 H130"
        fill="none"
        stroke={GROUND}
        strokeWidth={4}
        strokeLinecap="round"
      />
      {/* A plain group to animate (its children carry SVG transforms). */}
      <g>{shapes(s)}</g>
    </svg>
  )
}
