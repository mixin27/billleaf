import type { Metadata } from "next"

import { AdminFeatures } from "@/features/admin"

export const metadata: Metadata = { title: "Features" }

export default function Page() {
  return <AdminFeatures />
}
