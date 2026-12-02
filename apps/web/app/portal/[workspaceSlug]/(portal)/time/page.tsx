import type { Metadata } from "next"

import { PortalTimePage } from "@/features/portal"

export const metadata: Metadata = { title: "Time" }

export default async function Page({
  params,
}: {
  params: Promise<{ workspaceSlug: string }>
}) {
  const p = await params
  return <PortalTimePage slug={decodeURIComponent(p.workspaceSlug)} />
}
