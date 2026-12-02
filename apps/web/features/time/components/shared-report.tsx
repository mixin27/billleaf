"use client"

import {
  formatDuration,
  type SharedTimeReport,
  secondsToHours,
} from "@workspace/contracts"
import { Button } from "@workspace/ui/components/button"
import { Card, CardContent } from "@workspace/ui/components/card"

import { formatDate, money } from "@/lib/format"

/**
 * A time report as a client reads it: totals, time per project and every
 * entry (newest first), from a shared link or the client portal. Amounts
 * and who tracked the time show only when the workspace chose to.
 */
export function SharedTimeReportView({
  report: r,
  onPage,
  csvHref,
  controls,
}: {
  report: SharedTimeReport
  onPage: (page: number) => void
  /** Download link for the whole report as CSV. */
  csvHref?: string
  /** Extra controls next to the dates (the portal's month picker). */
  controls?: React.ReactNode
}) {
  const locale = r.locale
  const amounts = (a: { currency: string; amount: number }[]) =>
    a.map((x) => money(x.amount, x.currency, locale)).join(" + ")
  const pages = Math.max(1, Math.ceil(r.entries.total / r.entries.pageSize))
  const page = r.entries.page
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">
            {r.clientName ? `For ${r.clientName}` : r.workspace.name}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight">{r.title}</h1>
          <p className="text-sm text-muted-foreground">
            {formatDate(r.from, locale)} – {formatDate(r.to, locale)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {controls}
          {csvHref ? (
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={<a href={csvHref} download />}
            >
              Download CSV
            </Button>
          ) : null}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="Total" value={formatDuration(r.totalSeconds)} />
        <Stat label="Billable" value={formatDuration(r.billableSeconds)} />
        {r.showAmounts && r.amounts.length ? (
          <Stat label="Amount" value={amounts(r.amounts)} />
        ) : null}
      </dl>

      {r.byProject.length ? (
        <Card>
          <CardContent>
            <h2 className="mb-2 text-sm font-semibold">By project</h2>
            <ul className="divide-y text-sm">
              {r.byProject.map((p) => (
                <li
                  key={p.label}
                  className="flex items-center justify-between gap-4 py-2"
                >
                  <span className="min-w-0">
                    <span className="block truncate">{p.label}</span>
                    {p.clientName ? (
                      <span className="block text-xs text-muted-foreground">
                        {p.clientName}
                      </span>
                    ) : null}
                  </span>
                  <span className="text-right tabular-nums">
                    {formatDuration(p.seconds)}
                    {r.showAmounts && p.amounts.length ? (
                      <span className="block text-xs text-muted-foreground">
                        {amounts(p.amounts)}
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent>
          <h2 className="mb-2 text-sm font-semibold">
            Entries{" "}
            <span className="font-normal text-muted-foreground">
              ({r.entries.total})
            </span>
          </h2>
          {r.entries.items.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Date</th>
                    <th className="py-2 pr-3 font-medium">Work</th>
                    {r.showMembers ? (
                      <th className="py-2 pr-3 font-medium">By</th>
                    ) : null}
                    <th className="py-2 text-right font-medium">Hours</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {r.entries.items.map((e) => (
                    <tr key={e.id} className="align-top">
                      <td className="py-2 pr-3 whitespace-nowrap">
                        {formatDate(e.date, locale)}
                        {e.start ? (
                          <span className="block text-xs text-muted-foreground">
                            {e.start}–{e.end}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2 pr-3">
                        <span className="block">
                          {e.description || e.task || "No description"}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {[e.project, e.description ? e.task : null, ...e.tags]
                            .filter(Boolean)
                            .join(" · ")}
                          {e.billable ? "" : " · Not billable"}
                        </span>
                      </td>
                      {r.showMembers ? (
                        <td className="py-2 pr-3 whitespace-nowrap">
                          {e.member}
                        </td>
                      ) : null}
                      <td className="py-2 text-right tabular-nums">
                        {formatDuration(e.seconds)}
                        <span className="block text-xs text-muted-foreground">
                          {secondsToHours(e.seconds).toFixed(2)} h
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              No time in these dates.
            </p>
          )}
          {pages > 1 ? (
            <div className="mt-3 flex items-center justify-end gap-2 text-sm">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => onPage(page - 1)}
              >
                Previous
              </Button>
              <span className="text-muted-foreground">
                Page {page} of {pages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= pages}
                onClick={() => onPage(page + 1)}
              >
                Next
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
    </div>
  )
}
