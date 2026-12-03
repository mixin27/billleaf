"use client"

import { Wrench01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useQueryClient } from "@tanstack/react-query"
import { Logo } from "@workspace/brand/logo"
import { Button } from "@workspace/ui/components/button"
import * as React from "react"

import { api } from "@/lib/api"
import { useMaintenanceStore } from "@/lib/maintenance"

import { StatusLink } from "./status-link"
import { formatUntil } from "./when"

const RETRY_MS = 30_000

/**
 * Covers the app while the API answers 503 `maintenance`. Checks every
 * 30 seconds (and on "Try again") and steps aside once Billleaf is back.
 */
export function MaintenanceScreen() {
  const info = useMaintenanceStore((s) => s.info)
  const setInfo = useMaintenanceStore((s) => s.set)
  const queryClient = useQueryClient()
  const [checking, setChecking] = React.useState(false)

  const check = React.useCallback(async () => {
    setChecking(true)
    try {
      const { data } = await api.GET("/v1/public/status")
      if (data && !data.maintenance.on) {
        setInfo(null)
        await queryClient.invalidateQueries()
      } else if (data) {
        setInfo({
          message: data.maintenance.message ?? null,
          until: data.maintenance.until ?? null,
        })
      }
    } catch {
      // Still unreachable: try again later.
    } finally {
      setChecking(false)
    }
  }, [queryClient, setInfo])

  React.useEffect(() => {
    if (!info) return
    const id = window.setInterval(() => void check(), RETRY_MS)
    return () => window.clearInterval(id)
  }, [info, check])

  if (!info) return null
  const until = formatUntil(info.until)
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="maintenance-title"
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-6 bg-background p-6 text-center"
    >
      <Logo height={32} />
      <div className="flex size-14 items-center justify-center rounded-full bg-muted">
        <HugeiconsIcon icon={Wrench01Icon} className="size-7" />
      </div>
      <div className="max-w-md space-y-2">
        <h1 id="maintenance-title" className="text-2xl font-semibold">
          Down for maintenance
        </h1>
        <p className="text-muted-foreground">
          {info.message ||
            "Billleaf is being updated. Your data is safe; nothing is lost."}
        </p>
        {until ? (
          <p className="text-sm text-muted-foreground">
            We expect to be back by <strong>{until}</strong>.
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button onClick={() => void check()} disabled={checking}>
          {checking ? "Checking…" : "Try again"}
        </Button>
        <StatusLink className="text-sm font-medium underline underline-offset-4">
          Status page
        </StatusLink>
      </div>
      <p className="text-xs text-muted-foreground">
        This page checks again every 30 seconds.
      </p>
    </div>
  )
}
