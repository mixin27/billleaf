import { GrowingLeaf } from "@workspace/brand/growing-leaf"
import { TIER_COLORS, tierShapes } from "@workspace/brand/tier-badge"
import { ImageResponse } from "next/og"

import { fetchPublicPortfolio } from "@/features/portfolio"
import { env } from "@/lib/env"

export const revalidate = 60

/**
 * The yearly recap as a tall share image (1080×1350, for social posts):
 * the leaf at the start and end of the year, the tiers reached, the bands.
 * 404 out of season or when the page doesn't show its leaf.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ handle: string }> }
) {
  const { handle } = await params
  const p = await fetchPublicPortfolio(handle)
  const r = p?.recap
  if (!p || !r) return new Response("Not found", { status: 404 })
  const host = new URL(env.NEXT_PUBLIC_APP_URL).host
  const bands = [
    r.clientsBand ? `${r.clientsBand} clients paid` : null,
    r.hoursBand ? `${r.hoursBand} hours tracked` : null,
    r.rankBand ? `${r.rankBand}${r.category ? ` in ${r.category}` : ""}` : null,
  ].filter((b) => b !== null)

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        padding: "80px 72px",
        background: "#052E16",
        color: "#FFFFFF",
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ fontSize: 34, color: "#86EFAC" }}>{p.name}</div>
      <div style={{ fontSize: 96, fontWeight: 700, lineHeight: 1.05 }}>
        {`${r.year} on Billleaf`}
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "flex-end",
          gap: 40,
          marginTop: 64,
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 12,
          }}
        >
          <div
            style={{
              display: "flex",
              padding: 16,
              borderRadius: 32,
              background: "rgba(255,255,255,0.08)",
            }}
          >
            {GrowingLeaf({ stage: r.startStage, size: 220, title: "" })}
          </div>
          <div style={{ fontSize: 30, color: "#BBF7D0" }}>
            {r.startLevelName}
          </div>
        </div>
        <div style={{ fontSize: 80, color: "#86EFAC", marginBottom: 90 }}>
          →
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 12,
          }}
        >
          <div
            style={{
              display: "flex",
              padding: 16,
              borderRadius: 32,
              background: "rgba(255,255,255,0.16)",
            }}
          >
            {GrowingLeaf({ stage: r.endStage, size: 320, title: "" })}
          </div>
          <div style={{ fontSize: 40, fontWeight: 700 }}>{r.endLevelName}</div>
        </div>
      </div>

      {r.tiers.length ? (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 20,
            marginTop: 56,
          }}
        >
          {r.tiers.slice(0, 6).map((t) => (
            <div
              key={t.key}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 14,
                padding: "10px 22px 10px 10px",
                borderRadius: 999,
                background: "rgba(255,255,255,0.1)",
              }}
            >
              <svg viewBox="0 0 64 64" width={52} height={52}>
                {tierShapes(t.tier)}
              </svg>
              <div style={{ fontSize: 28 }}>{t.label}</div>
              <div
                style={{
                  fontSize: 24,
                  padding: "2px 12px",
                  borderRadius: 999,
                  background: TIER_COLORS[t.tier - 1]!.fill,
                  color: TIER_COLORS[t.tier - 1]!.ink,
                }}
              >
                {t.tierName}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {bands.length ? (
        <div style={{ display: "flex", gap: 16, marginTop: 40 }}>
          {bands.map((b) => (
            <div
              key={b}
              style={{
                fontSize: 28,
                padding: "8px 22px",
                borderRadius: 999,
                border: "2px solid rgba(255,255,255,0.3)",
              }}
            >
              {b}
            </div>
          ))}
        </div>
      ) : null}

      <div style={{ display: "flex", flex: 1 }} />
      <div style={{ fontSize: 30, color: "#86EFAC" }}>
        {`${host}/p/${handle}`}
      </div>
    </div>,
    {
      width: 1080,
      height: 1350,
      headers: { "cache-control": "public, max-age=300" },
    }
  )
}
