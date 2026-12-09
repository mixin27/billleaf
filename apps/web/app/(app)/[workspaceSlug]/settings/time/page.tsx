import type { Metadata } from "next"

import { TimeRulesSettings, TimesheetApprovalSettings } from "@/features/time"

export const metadata: Metadata = { title: "Time rules & approvals" }

export default function TimeSettingsPage() {
  return (
    <>
      <TimeRulesSettings />
      <TimesheetApprovalSettings />
    </>
  )
}
