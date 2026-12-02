import type { Metadata } from "next"

import { ContactPage } from "@/features/marketing"

export const metadata: Metadata = {
  title: "Contact",
  description: "Get help with Billleaf on the web, iPhone and Android.",
}

export default function Page() {
  return <ContactPage />
}
