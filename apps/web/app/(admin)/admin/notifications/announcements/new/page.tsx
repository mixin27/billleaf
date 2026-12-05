import type { Metadata } from "next"

import { AdminEmail } from "@/features/admin"

export const metadata: Metadata = { title: "New announcement" }

export default function Page() {
  return <AdminEmail channel="push" />
}
