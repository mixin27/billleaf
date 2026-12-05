import type { Metadata } from "next"

import { AdminNotifications } from "@/features/admin"

export const metadata: Metadata = { title: "Notifications" }

export default function Page() {
  return <AdminNotifications />
}
