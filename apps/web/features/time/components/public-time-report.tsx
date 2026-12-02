"use client"

import { Skeleton } from "@workspace/ui/components/skeleton"
import * as React from "react"

import { env } from "@/lib/env"

import { usePublicTimeReport } from "../api/shares"
import { SharedTimeReportView } from "./shared-report"

/** /share/time/<token>: a time report anyone with the link can read. */
export function PublicTimeReport({ token }: { token: string }) {
  const [page, setPage] = React.useState(1)
  const report = usePublicTimeReport(token, page)
  const brand = report.data?.workspace.brandColor
  return (
    <div className="flex min-h-svh flex-col bg-muted/30">
      <header
        className="border-b bg-background"
        style={brand ? { borderTop: `3px solid ${brand}` } : undefined}
      >
        <div className="mx-auto flex max-w-5xl items-center px-4 py-4 sm:px-6">
          <span className="text-base font-semibold">
            {report.data?.workspace.name ?? " "}
          </span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {report.error ? (
          <div className="rounded-xl border bg-background p-8 text-center">
            <p className="text-base font-semibold">
              This link doesn&apos;t work
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              It may have been turned off or expired. Ask whoever sent it for a
              new one.
            </p>
          </div>
        ) : !report.data ? (
          <Skeleton className="h-96 w-full" />
        ) : (
          <SharedTimeReportView
            report={report.data}
            onPage={setPage}
            csvHref={`${env.NEXT_PUBLIC_API_URL}/v1/public/time-shares/${encodeURIComponent(token)}/csv`}
          />
        )}
      </main>
      <footer className="py-6 text-center text-xs text-muted-foreground">
        Shared with{" "}
        <a className="underline" href="https://billleaf.com">
          Billleaf
        </a>
      </footer>
    </div>
  )
}
