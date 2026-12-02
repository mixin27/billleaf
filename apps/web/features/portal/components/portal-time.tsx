"use client"

import { Button } from "@workspace/ui/components/button"
import { Skeleton } from "@workspace/ui/components/skeleton"
import * as React from "react"

import { SharedTimeReportView } from "@/features/time"

import { usePortalTime } from "../api/queries"

const shift = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number)
  const d = new Date(Date.UTC(y!, m! - 1 + by, 1))
  return d.toISOString().slice(0, 7)
}

/** The portal's Time tab: your projects' time, a month at a time. */
export function PortalTimePage({ slug }: { slug: string }) {
  const [month, setMonth] = React.useState(() =>
    new Date().toISOString().slice(0, 7)
  )
  const [page, setPage] = React.useState(1)
  const time = usePortalTime(slug, month, page)
  const go = (by: number) => {
    setMonth((m) => shift(m, by))
    setPage(1)
  }
  if (time.error)
    return (
      <p className="text-sm text-muted-foreground">
        Time isn&apos;t shared in this portal.
      </p>
    )
  if (!time.data) return <Skeleton className="h-96 w-full" />
  return (
    <SharedTimeReportView
      report={{ ...time.data, title: "Time on your projects" }}
      onPage={setPage}
      controls={
        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" onClick={() => go(-1)}>
            Previous month
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={month >= new Date().toISOString().slice(0, 7)}
            onClick={() => go(1)}
          >
            Next month
          </Button>
        </div>
      }
    />
  )
}
