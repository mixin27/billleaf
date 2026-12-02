import type { Metadata } from "next"

import { PublicTimeReport } from "@/features/time"

export const metadata: Metadata = {
  title: "Time report",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
}

export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  return <PublicTimeReport token={decodeURIComponent(token)} />
}
