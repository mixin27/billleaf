import type { Metadata } from "next"

import { AdminEmail } from "@/features/admin"

export const metadata: Metadata = { title: "New email" }

export default function Page() {
  return <AdminEmail />
}
