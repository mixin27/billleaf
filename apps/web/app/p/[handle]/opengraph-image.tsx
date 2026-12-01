import { GrowingLeaf } from "@workspace/brand/growing-leaf"
import { ImageResponse } from "next/og"

import { fetchPublicPortfolio, publicLogoUrl } from "@/features/portfolio"
import { env } from "@/lib/env"

export const alt = "A business page on Billleaf"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"
export const revalidate = 60

/** The link preview: logo, name, tagline, the leaf and badges. */
export default async function Image({
  params,
}: {
  params: Promise<{ handle: string }>
}) {
  const { handle } = await params
  const p = await fetchPublicPortfolio(handle)
  const logo = p ? publicLogoUrl(p) : null
  const badges = p?.leaf?.badges.slice(0, 4) ?? []

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 48,
        padding: "72px 80px",
        background: "#F6FBF7",
        color: "#0F1A1A",
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={logo}
            width={96}
            height={96}
            alt=""
            style={{
              borderRadius: 20,
              background: "#FFFFFF",
              objectFit: "contain",
              marginBottom: 32,
            }}
          />
        ) : null}
        <div style={{ fontSize: 68, fontWeight: 700, lineHeight: 1.1 }}>
          {p?.name ?? "Billleaf"}
        </div>
        {p?.tagline ? (
          <div style={{ fontSize: 34, color: "#475569", marginTop: 18 }}>
            {p.tagline}
          </div>
        ) : null}
        {badges.length ? (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 12,
              marginTop: 36,
            }}
          >
            {badges.map((b) => (
              <div
                key={b.key}
                style={{
                  fontSize: 24,
                  padding: "8px 18px",
                  borderRadius: 999,
                  border: "2px solid #15803D",
                  color: "#15803D",
                }}
              >
                {b.label}
              </div>
            ))}
          </div>
        ) : null}
        <div style={{ fontSize: 24, color: "#64748B", marginTop: 40 }}>
          {`${new URL(env.NEXT_PUBLIC_APP_URL).host}/p/${handle}`}
        </div>
      </div>
      <GrowingLeaf stage={p?.leaf?.stage ?? 3} size={360} />
    </div>,
    size
  )
}
