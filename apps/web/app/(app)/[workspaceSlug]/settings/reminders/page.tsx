import type { Metadata } from "next"

import { InvoiceReminderSettings } from "@/features/workspace"

export const metadata: Metadata = { title: "Invoice reminders" }

export default function RemindersSettingsPage() {
  return <InvoiceReminderSettings />
}
