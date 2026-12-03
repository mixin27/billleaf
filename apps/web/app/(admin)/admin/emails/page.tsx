import type { Metadata } from "next"

import { AdminEmails } from "@/features/admin"

export const metadata: Metadata = { title: "Emails" }

export default function Page() {
  return <AdminEmails />
}
