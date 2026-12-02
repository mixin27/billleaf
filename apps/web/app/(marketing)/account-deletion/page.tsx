import type { Metadata } from "next"

import { AccountDeletion } from "@/features/marketing"

export const metadata: Metadata = {
  title: "Delete your account",
  description:
    "How to delete your Billleaf account from the app or the web, and what is removed.",
}

export default function Page() {
  return <AccountDeletion />
}
