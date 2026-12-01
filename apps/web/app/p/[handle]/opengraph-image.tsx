import { GrowingLeaf } from "@workspace/brand/growing-leaf"
import { TIER_COLORS, tierShapes } from "@workspace/brand/tier-badge"
import { ImageResponse } from "next/og"

import {
  CARD_RARITY,
  fetchPublicPortfolio,
  publicLogoUrl,
} from "@/features/portfolio"
import { env } from "@/lib/env"

export const alt = "A business page on Billleaf"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"
export const revalidate = 60

/**
 * The link preview as a collector card: its frame's rarity follows the
 * leaf's stage (Common for a seed to Legendary for a tree), with the leaf,
 * the level and the three best badges. Settings shows the same card,
 * tilting.
 */
export default async function Image({
  params,
}: {
  params: Promise<{ handle: string }>
}) {
  const { handle } = await params
  const p = await fetchPublicPortfolio(handle)
  const logo = p ? publicLogoUrl(p) : null
  const leaf = p?.leaf ?? null
  const stage = leaf?.stage ?? 3
  const rarity = CARD_RARITY[stage - 1]!
  const top = [...(leaf?.badges ?? [])]
    .sort((a, b) => b.tier - a.tier)
    .slice(0, 3)
  const host = new URL(env.NEXT_PUBLIC_APP_URL).host

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        gap: 64,
        padding: "0 80px",
        background: "#F6FBF7",
        color: "#0F1A1A",
        fontFamily: "sans-serif",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          width: 360,
          padding: 16,
          borderRadius: 28,
          background: rarity.frame,
          transform: "rotate(-4deg)",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: 22,
            color: rarity.ink,
            marginBottom: 10,
          }}
        >
          <span>{rarity.name}</span>
          <span>{leaf ? `Lv ${leaf.level}` : ""}</span>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            height: 300,
            borderRadius: 18,
            background: "#FFFFFF",
          }}
        >
          {GrowingLeaf({ stage, size: 270 })}
        </div>
        <div
          style={{
            fontSize: 34,
            fontWeight: 700,
            color: rarity.ink,
            marginTop: 14,
          }}
        >
          {leaf?.levelName ?? "Billleaf"}
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <div
              key={n}
              style={{
                flex: 1,
                height: 10,
                borderRadius: 5,
                background: n <= stage ? rarity.ink : "#FFFFFF",
              }}
            />
          ))}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={logo}
            width={88}
            height={88}
            alt=""
            style={{
              borderRadius: 20,
              background: "#FFFFFF",
              objectFit: "contain",
              marginBottom: 24,
            }}
          />
        ) : null}
        <div style={{ fontSize: 64, fontWeight: 700, lineHeight: 1.1 }}>
          {p?.name ?? "Billleaf"}
        </div>
        {p?.tagline ? (
          <div style={{ fontSize: 30, color: "#475569", marginTop: 14 }}>
            {p.tagline}
          </div>
        ) : null}
        {top.length ? (
          <div style={{ display: "flex", gap: 28, marginTop: 36 }}>
            {top.map((b) => (
              <div
                key={b.key}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  width: 130,
                }}
              >
                <svg viewBox="0 0 64 64" width={84} height={84}>
                  {tierShapes(b.tier)}
                </svg>
                <div
                  style={{
                    fontSize: 18,
                    marginTop: 8,
                    textAlign: "center",
                  }}
                >
                  {b.label}
                </div>
                <div
                  style={{
                    fontSize: 16,
                    marginTop: 6,
                    padding: "2px 12px",
                    borderRadius: 999,
                    background: TIER_COLORS[b.tier - 1]!.fill,
                    color: TIER_COLORS[b.tier - 1]!.ink,
                  }}
                >
                  {b.tierName}
                </div>
              </div>
            ))}
          </div>
        ) : null}
        <div style={{ fontSize: 24, color: "#64748B", marginTop: 36 }}>
          {`${host}/p/${handle}`}
        </div>
      </div>
    </div>,
    size
  )
}
