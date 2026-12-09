"use client"

import {
  type CreateTimeShareInput,
  PORTAL_TIME,
  type PortalTime,
  TIME_SHARE_PERIOD_LABELS,
  TIME_SHARE_PERIODS,
  type TimeShare,
  type TimeSharePeriod,
} from "@workspace/contracts"
import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import { Card, CardContent } from "@workspace/ui/components/card"
import { Checkbox } from "@workspace/ui/components/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import * as React from "react"
import { toast } from "sonner"

import { DateInput } from "@/components/form/date-input"
import { Field } from "@/components/form/field"
import { usePermissions } from "@/components/permissions/can"
import { useClients } from "@/features/clients"
import { useProjects } from "@/features/projects"
import {
  useUpdateWorkspaceProfile,
  useWorkspaceProfile,
} from "@/features/workspace"
import { errorMessage } from "@/lib/api"
import { docsUrl } from "@/lib/docs"
import { formatDate } from "@/lib/format"

import {
  useCreateTimeShare,
  useDeleteTimeShare,
  useRevokeTimeShare,
  useTimeShares,
} from "../api/shares"

const PORTAL_LABELS: Record<PortalTime, string> = {
  off: "Don't show time",
  hours: "Show hours",
  amounts: "Show hours and amounts",
}

const ANY = "__any__"

async function copy(url: string) {
  try {
    await navigator.clipboard.writeText(url)
    toast.success("Link copied")
  } catch {
    toast.message(url)
  }
}

/**
 * Settings → Client time sharing: what clients can see of your time. Their projects'
 * time in the client portal, and links to time reports you send them
 * (Clockify-style shared reports, ADR-0026).
 */
export function TimeSharingSettings() {
  const { can } = usePermissions()
  const profile = useWorkspaceProfile()
  const save = useUpdateWorkspaceProfile()
  const canShare = can("time.share")
  const shares = useTimeShares(canShare)
  const revoke = useRevokeTimeShare()
  const remove = useDeleteTimeShare()
  const [creating, setCreating] = React.useState(false)
  const p = profile.data
  if (!p) return null
  return (
    <Card id="time-sharing">
      <CardContent className="flex flex-col gap-4">
        <div>
          <p className="text-base font-semibold">Share time with clients</p>
          <p className="text-sm text-muted-foreground">
            Let clients see the time you track for them: in their client portal,
            or through a link you send. They never see costs or your other
            clients.{" "}
            <a
              className="underline"
              href={docsUrl("/docs/work/time-tracking#share-time-with-clients")}
              target="_blank"
              rel="noreferrer"
            >
              Learn more
            </a>
          </p>
        </div>

        <Field
          label="Client portal"
          htmlFor="portal-time"
          hint="Adds a Time tab with their projects' time, by month."
        >
          <Select
            items={PORTAL_LABELS}
            value={p.portalTime}
            disabled={!can("workspace.update") || save.isPending}
            onValueChange={(v) =>
              save.mutate(
                { portalTime: v as PortalTime },
                {
                  onSuccess: () => toast.success("Saved"),
                  onError: (e) => toast.error(errorMessage(e)),
                }
              )
            }
          >
            <SelectTrigger id="portal-time" className="w-full sm:w-72">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PORTAL_TIME.map((v) => (
                <SelectItem key={v} value={v}>
                  {PORTAL_LABELS[v]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        {canShare ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <Label>Shared links</Label>
              <Button size="sm" onClick={() => setCreating(true)}>
                New link
              </Button>
            </div>
            {shares.data?.items.length ? (
              <ul className="divide-y rounded-lg border text-sm">
                {shares.data.items.map((s) => (
                  <ShareRow
                    key={s.id}
                    share={s}
                    locale={p.locale}
                    busy={revoke.isPending || remove.isPending}
                    onRevoke={() =>
                      revoke.mutate(s.id, {
                        onSuccess: () => toast.success("Link turned off"),
                        onError: (e) => toast.error(errorMessage(e)),
                      })
                    }
                    onDelete={() =>
                      remove.mutate(s.id, {
                        onError: (e) => toast.error(errorMessage(e)),
                      })
                    }
                  />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                No links yet. A link shows a client&apos;s time for this week,
                this month or dates you choose, and keeps up as you track.
              </p>
            )}
          </div>
        ) : null}
      </CardContent>
      <ShareTimeDialog open={creating} onOpenChange={setCreating} />
    </Card>
  )
}

function ShareRow({
  share: s,
  locale,
  busy,
  onRevoke,
  onDelete,
}: {
  share: TimeShare
  locale: string
  busy: boolean
  onRevoke: () => void
  onDelete: () => void
}) {
  const period =
    s.period === "custom" && s.from && s.to
      ? `${formatDate(s.from, locale)} – ${formatDate(s.to, locale)}`
      : TIME_SHARE_PERIOD_LABELS[s.period]
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 font-medium">
          <span className="truncate">{s.name}</span>
          {s.status !== "active" ? (
            <Badge variant="secondary">
              {s.status === "revoked" ? "Turned off" : "Expired"}
            </Badge>
          ) : null}
        </p>
        <p className="text-xs text-muted-foreground">
          {[
            s.clientName ?? "All clients",
            period,
            s.showAmounts ? "with amounts" : "hours only",
            s.lastViewedAt
              ? `viewed ${formatDate(s.lastViewedAt.slice(0, 10), locale)}`
              : "not viewed yet",
          ].join(" · ")}
        </p>
      </div>
      <div className="flex gap-1.5">
        {s.status === "active" ? (
          <>
            <Button size="sm" variant="outline" onClick={() => copy(s.url)}>
              Copy link
            </Button>
            <Button
              size="sm"
              variant="outline"
              nativeButton={false}
              render={<a href={s.url} target="_blank" rel="noreferrer" />}
            >
              Open
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={onRevoke}
            >
              Turn off
            </Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" disabled={busy} onClick={onDelete}>
            Delete
          </Button>
        )}
      </div>
    </li>
  )
}

/**
 * Create a link to a time report: whose time, which dates, and what the
 * reader sees. `clientId` starts it for one client (from their page).
 */
export function ShareTimeDialog({
  open,
  onOpenChange,
  clientId: fixedClient,
  clientName,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  clientId?: string
  clientName?: string
}) {
  const create = useCreateTimeShare()
  const clients = useClients({ pageSize: 100 } as never, open && !fixedClient)
  const [clientId, setClientId] = React.useState<string | null>(
    fixedClient ?? null
  )
  const projects = useProjects(
    { clientId: clientId ?? undefined, pageSize: 100 } as never,
    open && Boolean(clientId)
  )
  const [name, setName] = React.useState("")
  const [period, setPeriod] = React.useState<TimeSharePeriod>("this_month")
  const [from, setFrom] = React.useState("")
  const [to, setTo] = React.useState("")
  const [projectIds, setProjectIds] = React.useState<string[]>([])
  const [billableOnly, setBillableOnly] = React.useState(false)
  const [showAmounts, setShowAmounts] = React.useState(false)
  const [showMembers, setShowMembers] = React.useState(false)
  const [created, setCreated] = React.useState<TimeShare | null>(null)

  React.useEffect(() => {
    if (!open) return
    setClientId(fixedClient ?? null)
    setName(clientName ? `Time for ${clientName}` : "")
    setPeriod("this_month")
    setFrom("")
    setTo("")
    setProjectIds([])
    setBillableOnly(false)
    setShowAmounts(false)
    setShowMembers(false)
    setCreated(null)
  }, [open, fixedClient, clientName])

  const clientItems: Record<string, string> = Object.fromEntries([
    [ANY, "All clients"],
    ...(clients.data?.items ?? []).map((c) => [c.id, c.name] as const),
  ])
  const badDates = period === "custom" && (!from || !to || from > to)
  const submit = () => {
    const body: CreateTimeShareInput = {
      name: name.trim(),
      clientId,
      projectIds,
      period,
      ...(period === "custom" ? { from, to } : {}),
      billableOnly,
      showAmounts,
      showMembers,
    }
    create.mutate(body, {
      onSuccess: (s) => {
        setCreated(s)
        void copy(s.url)
      },
      onError: (e) => toast.error(errorMessage(e)),
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{created ? "Link ready" : "Share time"}</DialogTitle>
          <DialogDescription>
            {created
              ? "Anyone with this link can see the report. Turn it off in Settings → Client time sharing any time."
              : "A read-only report of tracked time that keeps up as you track."}
          </DialogDescription>
        </DialogHeader>
        {created ? (
          <div className="flex gap-2">
            <Input readOnly value={created.url} aria-label="Link" />
            <Button variant="outline" onClick={() => copy(created.url)}>
              Copy
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <Field label="Name" htmlFor="share-name">
              <Input
                id="share-name"
                value={name}
                maxLength={80}
                placeholder="December for Noodle House"
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            {fixedClient ? null : (
              <Field label="Client" htmlFor="share-client">
                <Select
                  items={clientItems}
                  value={clientId ?? ANY}
                  onValueChange={(v) => {
                    setClientId(v === ANY ? null : (v as string))
                    setProjectIds([])
                  }}
                >
                  <SelectTrigger id="share-client" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(clientItems).map(([id, label]) => (
                      <SelectItem key={id} value={id}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
            {clientId && projects.data?.items.length ? (
              <fieldset className="flex flex-col gap-1.5">
                <legend className="mb-1 text-sm font-medium">
                  Projects{" "}
                  <span className="font-normal text-muted-foreground">
                    (none ticked = all of them)
                  </span>
                </legend>
                {projects.data.items.map((pr) => (
                  <Label
                    key={pr.id}
                    className="flex items-center gap-2 font-normal"
                  >
                    <Checkbox
                      checked={projectIds.includes(pr.id)}
                      onCheckedChange={(v) =>
                        setProjectIds((ids) =>
                          v ? [...ids, pr.id] : ids.filter((x) => x !== pr.id)
                        )
                      }
                    />
                    {pr.name}
                  </Label>
                ))}
              </fieldset>
            ) : null}
            <Field label="Dates" htmlFor="share-period">
              <Select
                items={TIME_SHARE_PERIOD_LABELS}
                value={period}
                onValueChange={(v) => setPeriod(v as TimeSharePeriod)}
              >
                <SelectTrigger id="share-period" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TIME_SHARE_PERIODS.map((v) => (
                    <SelectItem key={v} value={v}>
                      {TIME_SHARE_PERIOD_LABELS[v]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {period === "custom" ? (
              <div className="grid grid-cols-2 gap-3">
                <Field label="From" htmlFor="share-from">
                  <DateInput id="share-from" value={from} onChange={setFrom} />
                </Field>
                <Field
                  label="To"
                  htmlFor="share-to"
                  error={
                    from && to && from > to ? "Before the start" : undefined
                  }
                >
                  <DateInput id="share-to" value={to} onChange={setTo} />
                </Field>
              </div>
            ) : null}
            <div className="flex flex-col gap-2">
              {(
                [
                  ["Only billable time", billableOnly, setBillableOnly],
                  ["Show amounts (hours × rate)", showAmounts, setShowAmounts],
                  ["Show who tracked it", showMembers, setShowMembers],
                ] as const
              ).map(([label, value, set]) => (
                <Label
                  key={label}
                  className="flex items-center gap-2 font-normal"
                >
                  <Checkbox
                    checked={value}
                    onCheckedChange={(v) => set(Boolean(v))}
                  />
                  {label}
                </Label>
              ))}
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {created ? "Done" : "Cancel"}
          </Button>
          {created ? null : (
            <Button
              disabled={!name.trim() || badDates || create.isPending}
              onClick={submit}
            >
              Create link
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
