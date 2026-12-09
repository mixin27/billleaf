import type { Metadata } from "next"

import { TimeSharingSettings } from "@/features/time"

export const metadata: Metadata = { title: "Client time sharing" }

export default function TimeSharingSettingsPage() {
  return <TimeSharingSettings />
}
