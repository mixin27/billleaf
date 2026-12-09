import type { Metadata } from "next"

import { WorkspaceProfileForm } from "@/features/workspace"

import { OldSectionRedirect } from "./old-section-redirect"

export const metadata: Metadata = { title: "General settings" }

export default function GeneralSettingsPage() {
  return (
    <>
      <OldSectionRedirect />
      <WorkspaceProfileForm />
    </>
  )
}
