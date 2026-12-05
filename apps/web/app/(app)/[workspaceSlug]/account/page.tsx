import type { Metadata } from "next"

import { PageHeader } from "@/components/page-header"
import {
  DeleteAccount,
  EmailPreferences,
  TwoFactorSettings,
} from "@/features/auth"
import { NewsNotificationSetting } from "@/features/notifications"

export const metadata: Metadata = { title: "Your account" }

export default function AccountPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Your account"
        description="Your sign-in, the emails and notifications you get, and your account."
      />
      <TwoFactorSettings />
      <EmailPreferences />
      <NewsNotificationSetting />
      <DeleteAccount />
    </div>
  )
}
