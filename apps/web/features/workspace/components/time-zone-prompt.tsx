"use client"

import { deviceTimeZone, sameClock, timeZoneLabel } from "@workspace/contracts"
import { Button } from "@workspace/ui/components/button"
import * as React from "react"
import { toast } from "sonner"

import { usePermissions } from "@/components/permissions/can"
import { errorMessage } from "@/lib/api"

import { useUpdateWorkspaceProfile } from "../api/mutations"
import { useWorkspaceProfile } from "../api/queries"
import { useWorkspaceStore } from "../stores/workspace-store"

const key = (id: string) => `billleaf.tz-prompt.${id}`

/**
 * Workspaces made before time zones were set at sign-up are on UTC. Offer
 * the browser's zone once, to people who can change it.
 */
export function TimeZonePrompt() {
  const { can } = usePermissions()
  const ws = useWorkspaceStore((s) => s.workspace)
  const profile = useWorkspaceProfile()
  const update = useUpdateWorkspaceProfile()
  const [dismissed, setDismissed] = React.useState(true)
  React.useEffect(() => {
    if (ws) setDismissed(localStorage.getItem(key(ws.id)) === "1")
  }, [ws])

  const device = React.useMemo(deviceTimeZone, [])
  const tz = profile.data?.timezone
  if (
    !ws ||
    dismissed ||
    !device ||
    tz !== "UTC" ||
    sameClock(device, "UTC") ||
    !can("workspace.update")
  )
    return null

  const close = () => {
    localStorage.setItem(key(ws.id), "1")
    setDismissed(true)
  }
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-muted px-4 py-2 text-sm"
    >
      <span className="min-w-0 flex-1">
        {ws.name} shows times in UTC. Switch to your time zone,{" "}
        <strong className="font-medium">{timeZoneLabel(device)}</strong>?
      </span>
      <Button
        size="sm"
        disabled={update.isPending}
        onClick={() =>
          update.mutate(
            { timezone: device },
            {
              onSuccess: () => {
                toast.success(`Times now show in ${timeZoneLabel(device)}`)
                close()
              },
              onError: (e) => toast.error(errorMessage(e)),
            }
          )
        }
      >
        Switch
      </Button>
      <Button size="sm" variant="ghost" onClick={close}>
        Keep UTC
      </Button>
    </div>
  )
}
