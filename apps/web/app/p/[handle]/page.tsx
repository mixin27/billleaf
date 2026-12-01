import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { fetchPublicPortfolio, PublicPortfolioPage } from "@/features/portfolio"

/** Re-rendered at most once a minute (PUBLIC_PORTFOLIO_REVALIDATE). */
export const revalidate = 60

type Props = { params: Promise<{ handle: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params
  const p = await fetchPublicPortfolio(handle)
  if (!p) return { title: "Page not found", robots: { index: false } }
  const description =
    p.tagline ?? p.about?.slice(0, 160) ?? `${p.name} on Billleaf`
  return {
    title: p.name,
    description,
    alternates: { canonical: `/p/${p.handle}` },
    openGraph: {
      type: "profile",
      title: p.name,
      description,
      url: `/p/${p.handle}`,
    },
    twitter: { card: "summary_large_image", title: p.name, description },
  }
}

export default async function PortfolioPage({ params }: Props) {
  const { handle } = await params
  const p = await fetchPublicPortfolio(handle)
  if (!p) notFound()
  return <PublicPortfolioPage portfolio={p} />
}
