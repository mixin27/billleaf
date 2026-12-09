"use client"

import { useParams, useRouter } from "next/navigation"
import * as React from "react"

/** Sections that used to be on General, by their old #anchor. */
const MOVED: Record<string, string> = {
  "#reminders": "/settings/reminders",
  "#time-rules": "/settings/time",
  "#timesheet-approvals": "/settings/time",
  "#time-sharing": "/settings/time-sharing",
}

/** Old links (emails, bookmarks) to a section of General land on its page. */
export function OldSectionRedirect() {
  const router = useRouter()
  const { workspaceSlug } = useParams<{ workspaceSlug: string }>()
  React.useEffect(() => {
    const to = MOVED[window.location.hash]
    if (to) router.replace(`/${workspaceSlug}${to}`)
  }, [router, workspaceSlug])
  return null
}
