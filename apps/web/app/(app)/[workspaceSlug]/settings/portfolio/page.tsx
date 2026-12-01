import type { Metadata } from "next"

import { PortfolioSettings } from "@/features/portfolio"

export const metadata: Metadata = { title: "Portfolio" }

export default function PortfolioPage() {
  return <PortfolioSettings />
}
