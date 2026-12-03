import type { Metadata } from "next"

import { AdminEmail } from "@/features/admin"

export const metadata: Metadata = { title: "New email" }

/** `?subject=&body=` prefill an announcement (from Admin › Notices). */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const one = (v: string | string[] | undefined) =>
    typeof v === "string" ? v : undefined
  const subject = one(sp.subject)
  const bodyMd = one(sp.body)
  return (
    <AdminEmail prefill={subject || bodyMd ? { subject, bodyMd } : undefined} />
  )
}
