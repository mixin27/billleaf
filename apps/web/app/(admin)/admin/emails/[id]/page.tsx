import type { Metadata } from "next"

import { AdminEmail } from "@/features/admin"

export const metadata: Metadata = { title: "Email" }

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return <AdminEmail id={id} />
}
