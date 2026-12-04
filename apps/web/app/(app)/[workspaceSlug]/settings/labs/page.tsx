import type { Metadata } from "next"

import { LabsSettings } from "@/features/labs"

export const metadata: Metadata = { title: "Labs" }

export default function LabsSettingsPage() {
  return <LabsSettings />
}
