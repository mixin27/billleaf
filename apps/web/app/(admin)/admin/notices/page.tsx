import type { Metadata } from "next"

import { AdminNotices } from "@/features/admin"

export const metadata: Metadata = { title: "Notices" }

export default function Page() {
  return <AdminNotices />
}
