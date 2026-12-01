"use client"

import type { PortfolioStatsDay } from "@workspace/contracts"
import * as React from "react"

import { FormSection } from "@/components/form/field"

import { usePortfolioAnalytics } from "../api/queries"

const fmtDay = (day: string) =>
  new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`))

/**
 * Settings → Portfolio → Visitors: the last 30 days of the public page
 * (counts only, ADR-0023). Totals, then daily views as bars.
 */
export function AnalyticsSection({ published }: { published: boolean }) {
  const q = usePortfolioAnalytics(30)
  const data = q.data
  return (
    <FormSection
      title="Visitors"
      description="The last 30 days of your public page. Counts only: no cookies, and nothing about who visited."
    >
      <div className="flex flex-col gap-4 sm:col-span-2">
        {!published ? (
          <p className="text-sm text-muted-foreground">
            Counting starts when your page is published.
          </p>
        ) : null}
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile label="Views" value={data?.totals.views} />
          <Tile label="Visitors" value={data?.totals.visitors} />
          <Tile label="Hire me opened" value={data?.totals.hireOpens} />
          <Tile label="Requests sent" value={data?.totals.hireRequests} />
        </dl>
        {data ? <ViewsChart days={data.days} /> : null}
      </div>
    </FormSection>
  )
}

function Tile({ label, value }: { label: string; value: number | undefined }) {
  return (
    <div className="rounded-lg bg-muted p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-medium tabular-nums">
        {value === undefined ? "–" : value.toLocaleString()}
      </dd>
    </div>
  )
}

function ViewsChart({ days }: { days: PortfolioStatsDay[] }) {
  const [hover, setHover] = React.useState<number | null>(null)
  const peak = Math.max(0, ...days.map((d) => d.views))
  const max = Math.max(1, peak)
  const shown = hover === null ? null : days[hover]!
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="flex justify-between text-xs text-muted-foreground">
        <span>Views per day</span>
        <span aria-live="polite">
          {shown
            ? `${fmtDay(shown.day)}: ${shown.views} views · ${shown.visitors} visitors`
            : `Most in a day: ${peak}`}
        </span>
      </figcaption>
      <div
        className="flex h-28 items-end gap-[2px] border-b border-border"
        onMouseLeave={() => setHover(null)}
        aria-hidden
      >
        {days.map((d, i) => (
          <div
            key={d.day}
            className="flex h-full flex-1 items-end"
            onMouseEnter={() => setHover(i)}
          >
            <div
              className={
                hover === i
                  ? "w-full rounded-t-[4px] bg-emerald-700 dark:bg-emerald-400"
                  : "w-full rounded-t-[4px] bg-emerald-500"
              }
              style={{
                height: d.views ? `${Math.max(4, (d.views / max) * 100)}%` : 0,
              }}
            />
          </div>
        ))}
      </div>
      <div
        className="flex justify-between text-[11px] text-muted-foreground"
        aria-hidden
      >
        <span>{fmtDay(days[0]!.day)}</span>
        <span>{fmtDay(days.at(-1)!.day)}</span>
      </div>
      <table className="sr-only">
        <caption>Views and visitors per day</caption>
        <thead>
          <tr>
            <th>Day</th>
            <th>Views</th>
            <th>Visitors</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}>
              <td>{fmtDay(d.day)}</td>
              <td>{d.views}</td>
              <td>{d.visitors}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}
