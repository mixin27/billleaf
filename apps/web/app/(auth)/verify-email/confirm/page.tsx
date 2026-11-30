import type { Metadata } from "next"
import { Suspense } from "react"

import { VerifyEmailConfirm } from "@/features/auth"

export const metadata: Metadata = { title: "Verify your email" }

export default function VerifyEmailConfirmPage() {
  return (
    <Suspense>
      <VerifyEmailConfirm />
    </Suspense>
  )
}
