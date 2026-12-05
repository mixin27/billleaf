"use client"

import {
  PUSH_DELIVERY_SOURCES,
  PUSH_DELIVERY_STATUSES,
  type AdminPushDevice,
  type AdminPushTestResult,
  type PushDeliveryStatus,
} from "@workspace/contracts"
import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import { Input } from "@workspace/ui/components/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@workspace/ui/components/tabs"
import Link from "next/link"
import {
  parseAsInteger,
  parseAsString,
  parseAsStringLiteral,
  useQueryState,
} from "nuqs"
import * as React from "react"
import { toast } from "sonner"

import { PageHeader } from "@/components/page-header"
import { ColumnChart } from "@/features/dashboard"
import { errorMessage } from "@/lib/api"

import {
  usePushDeliveries,
  usePushHealth,
  useRemoveDevice,
  useSendTestPush,
  useUserDevices,
} from "../api/push"
import { AdminAnnouncements } from "./admin-emails"
import { ReasonDialog } from "./reason-dialog"

const STATUS_LABELS: Record<PushDeliveryStatus, string> = {
  accepted: "Sent",
  delivered: "Delivered",
  refused: "Refused",
  gone: "Gone",
  failed: "Failed",
}
const SOURCE_LABELS: Record<(typeof PUSH_DELIVERY_SOURCES)[number], string> = {
  activity: "Activity",
  silent: "Silent",
  test: "Test",
  announcement: "Announcement",
}
const PLATFORM_LABELS = { ios: "iOS", android: "Android" } as const

const when = (iso: string) =>
  new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso))

function StatusBadge({ status }: { status: PushDeliveryStatus }) {
  const variant =
    status === "delivered"
      ? "default"
      : status === "accepted"
        ? "secondary"
        : status === "gone"
          ? "outline"
          : "destructive"
  return <Badge variant={variant}>{STATUS_LABELS[status]}</Badge>
}

const TABS = ["health", "log", "announcements"] as const

/** Admin → Notifications: how pushes are doing, and every push sent. */
export function AdminNotifications() {
  const [tab, setTab] = useQueryState(
    "tab",
    parseAsStringLiteral(TABS).withDefault("health")
  )
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Notifications"
        description="Push notifications sent to the mobile apps, what Apple and Google did with them (kept for 30 days), and announcements to send."
      />
      <Tabs value={tab} onValueChange={(v) => void setTab(v as never)}>
        <TabsList>
          <TabsTrigger value="health">Health</TabsTrigger>
          <TabsTrigger value="log">Log</TabsTrigger>
          <TabsTrigger value="announcements">Announcements</TabsTrigger>
        </TabsList>
      </Tabs>
      {tab === "health" ? (
        <PushHealth />
      ) : tab === "log" ? (
        <PushLog />
      ) : (
        <AdminAnnouncements />
      )}
    </div>
  )
}

function Tile({
  label,
  value,
  hint,
}: {
  label: string
  value: string | number
  hint?: string
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1">
        <p className="text-xs font-medium text-muted-foreground uppercase">
          {label}
        </p>
        <p className="text-2xl font-semibold tabular-nums">{value}</p>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </CardContent>
    </Card>
  )
}

const pct = (n: number, of: number) =>
  of ? `${Math.round((n / of) * 100)}%` : "—"

function PushHealth() {
  const [days, setDays] = React.useState<7 | 30>(7)
  const q = usePushHealth({ days })
  const fmtDay = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  })
  if (q.isPending) return <Skeleton className="h-64 w-full" />
  if (q.error)
    return <p className="text-sm text-destructive">{q.error.message}</p>
  const h = q.data
  const t = h.totals
  const problems = t.refused + t.failed
  return (
    <div className="flex flex-col gap-6">
      <Tabs
        value={String(days)}
        onValueChange={(v) => setDays(Number(v) as 7 | 30)}
      >
        <TabsList>
          <TabsTrigger value="7">7 days</TabsTrigger>
          <TabsTrigger value="30">30 days</TabsTrigger>
        </TabsList>
      </Tabs>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          label="Sent"
          value={t.total}
          hint={h.byPlatform
            .map(
              (p) =>
                `${p.platform ? PLATFORM_LABELS[p.platform] : "Removed device"} ${p.total}`
            )
            .join(" · ")}
        />
        <Tile
          label="Delivered"
          value={pct(t.delivered, t.total - t.accepted)}
          hint={`${t.delivered} of ${t.total - t.accepted} with a result · ${t.accepted} waiting for a receipt`}
        />
        <Tile
          label="Failed"
          value={problems}
          hint={`${t.refused} refused by Expo · ${t.failed} by Apple or Google`}
        />
        <Tile
          label="Gone"
          value={t.gone}
          hint="App removed or token expired; the device was forgotten"
        />
      </div>
      <Card>
        <CardContent className="flex flex-col gap-3">
          <p className="text-base font-semibold">Pushes per day</p>
          <ColumnChart
            caption="Pushes per day"
            data={h.byDay.map((d) => ({
              key: d.day,
              label: fmtDay.format(new Date(`${d.day}T00:00:00Z`)),
              value: d.total,
              display:
                d.refused + d.failed
                  ? `${d.total} (${d.refused + d.failed} failed)`
                  : String(d.total),
            }))}
          />
        </CardContent>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Errors</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col divide-y text-sm">
            {h.errors.length === 0 ? (
              <p className="text-muted-foreground">No errors.</p>
            ) : (
              h.errors.map((e) => (
                <div
                  key={e.error}
                  className="flex items-center justify-between gap-3 py-2"
                >
                  <span className="font-mono text-xs break-all">{e.error}</span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {e.count} · last {when(e.lastAt)}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Devices by app version</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col divide-y text-sm">
            {h.devices.length === 0 ? (
              <p className="text-muted-foreground">No devices registered.</p>
            ) : (
              h.devices.map((d) => (
                <div
                  key={`${d.platform}:${d.appVersion}`}
                  className="flex items-center justify-between py-2"
                >
                  <span>
                    {PLATFORM_LABELS[d.platform]} {d.appVersion ?? "unknown"}
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    {d.count}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

const ANY = "any"

function FilterSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T | null
  options: Record<T, string>
  onChange: (v: T | null) => void
}) {
  const items = { [ANY]: `Any ${label.toLowerCase()}`, ...options }
  return (
    <Select
      items={items}
      value={value ?? ANY}
      onValueChange={(v) => onChange(!v || v === ANY ? null : (v as T))}
    >
      <SelectTrigger aria-label={label} className="w-40">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(items).map(([k, v]) => (
          <SelectItem key={k} value={k}>
            {v as string}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

const PAGE_SIZE = 50

function PushLog() {
  const [status, setStatus] = useQueryState(
    "status",
    parseAsStringLiteral(PUSH_DELIVERY_STATUSES)
  )
  const [source, setSource] = useQueryState(
    "source",
    parseAsStringLiteral(PUSH_DELIVERY_SOURCES)
  )
  const [platform, setPlatform] = useQueryState(
    "platform",
    parseAsStringLiteral(["ios", "android"] as const)
  )
  const [user, setUser] = useQueryState("user", parseAsString.withDefault(""))
  const [page, setPage] = useQueryState("page", parseAsInteger.withDefault(1))
  const [search, setSearch] = React.useState(user)
  React.useEffect(() => {
    const t = setTimeout(() => {
      if (search !== user) {
        void setUser(search || null)
        void setPage(null)
      }
    }, 300)
    return () => clearTimeout(t)
  }, [search, user, setUser, setPage])

  const q = usePushDeliveries({
    status: status ?? undefined,
    source: source ?? undefined,
    platform: platform ?? undefined,
    user: user || undefined,
    page,
    pageSize: PAGE_SIZE,
  })
  const filter =
    <T,>(set: (v: T) => Promise<unknown>) =>
    (v: T) => {
      void set(v)
      void setPage(null)
    }
  const pages = q.data ? Math.max(1, Math.ceil(q.data.total / PAGE_SIZE)) : 1

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <Input
          placeholder="User email"
          aria-label="User email"
          className="w-56"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <FilterSelect
          label="Status"
          value={status}
          options={STATUS_LABELS}
          onChange={filter(setStatus)}
        />
        <FilterSelect
          label="Source"
          value={source}
          options={SOURCE_LABELS}
          onChange={filter(setSource)}
        />
        <FilterSelect
          label="Platform"
          value={platform}
          options={PLATFORM_LABELS}
          onChange={filter(setPlatform)}
        />
      </div>
      {q.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : q.error ? (
        <p className="text-sm text-destructive">{q.error.message}</p>
      ) : q.data.items.length === 0 ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          No pushes match.
        </p>
      ) : (
        <>
          <div className="flex flex-col divide-y rounded-lg border">
            {q.data.items.map((d) => (
              <div
                key={d.id}
                className="flex flex-col gap-1 p-3 text-sm sm:flex-row sm:items-start sm:gap-4"
              >
                <div className="flex shrink-0 items-center gap-2 sm:w-28">
                  <StatusBadge status={d.status} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">
                      {d.pushType ?? SOURCE_LABELS[d.source]}
                    </span>
                    <Badge variant="outline">{SOURCE_LABELS[d.source]}</Badge>
                    {d.platform ? (
                      <span className="text-xs text-muted-foreground">
                        {PLATFORM_LABELS[d.platform]}
                      </span>
                    ) : null}
                  </p>
                  {d.user ? (
                    <Link
                      href={`/admin/users/${d.user.id}`}
                      className="text-xs text-muted-foreground hover:underline"
                    >
                      {d.user.name} · {d.user.email}
                    </Link>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Device removed
                    </p>
                  )}
                  {d.error ? (
                    <p className="mt-1 font-mono text-xs break-all text-destructive">
                      {d.error}
                      {d.message ? `: ${d.message}` : ""}
                    </p>
                  ) : null}
                </div>
                <p className="shrink-0 text-xs text-muted-foreground">
                  {when(d.createdAt)}
                </p>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground tabular-nums">
              {q.data.total} push{q.data.total === 1 ? "" : "es"} · page {page}{" "}
              of {pages}
            </span>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => void setPage(page - 1 > 1 ? page - 1 : null)}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= pages}
                onClick={() => void setPage(page + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

const TEST_RESULT: Record<AdminPushTestResult["status"], string> = {
  accepted:
    "Sent. Check the phone; the receipt shows up in the log in about 15 minutes.",
  gone: "This device is gone (app removed or token expired), so it was forgotten.",
  refused: "Expo refused it",
}

function DeviceRow({ device }: { device: AdminPushDevice }) {
  const test = useSendTestPush()
  const [removing, setRemoving] = React.useState(false)
  const remove = useRemoveDevice(device.id)
  const result = test.data
  return (
    <div className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-medium">
            {device.deviceName ?? PLATFORM_LABELS[device.platform]}
          </span>
          <Badge variant="outline">{PLATFORM_LABELS[device.platform]}</Badge>
          {device.appVersion ? (
            <span className="text-xs text-muted-foreground">
              App {device.appVersion}
            </span>
          ) : null}
        </p>
        <p className="text-xs text-muted-foreground">
          Added {when(device.createdAt)} · last seen {when(device.lastSeenAt)}
        </p>
        {device.lastDelivery ? (
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            Last push {when(device.lastDelivery.createdAt)}
            <StatusBadge status={device.lastDelivery.status} />
            {device.lastDelivery.error ? (
              <span className="font-mono text-destructive">
                {device.lastDelivery.error}
              </span>
            ) : null}
          </p>
        ) : (
          <p className="mt-1 text-xs text-muted-foreground">
            No pushes in the last 30 days.
          </p>
        )}
        {result ? (
          <p
            role="status"
            className={
              result.status === "accepted"
                ? "mt-1 text-xs"
                : "mt-1 text-xs text-destructive"
            }
          >
            {TEST_RESULT[result.status]}
            {result.error && result.status === "refused"
              ? `: ${result.error}`
              : ""}
          </p>
        ) : null}
      </div>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={test.isPending}
          onClick={() =>
            test.mutate(device.id, {
              onError: (e) => toast.error(errorMessage(e)),
            })
          }
        >
          Send test
        </Button>
        <Button size="sm" variant="outline" onClick={() => setRemoving(true)}>
          Remove
        </Button>
      </div>
      <ReasonDialog
        open={removing}
        onClose={() => setRemoving(false)}
        title="Remove this device?"
        description="It stops getting push notifications until the app registers again (next time it opens, if notifications are allowed)."
        submit="Remove device"
        mutation={remove}
        done="Device removed"
      />
    </div>
  )
}

/** A user's phones on the admin user page. */
export function UserDevices({ userId }: { userId: string }) {
  const q = useUserDevices(userId)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          Devices{q.data ? ` (${q.data.items.length})` : ""}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col divide-y text-sm">
        {q.isPending ? (
          <Skeleton className="h-12 w-full" />
        ) : q.error ? (
          <p className="text-destructive">{q.error.message}</p>
        ) : q.data.items.length === 0 ? (
          <p className="text-muted-foreground">
            No phones get push notifications.
          </p>
        ) : (
          q.data.items.map((d) => <DeviceRow key={d.id} device={d} />)
        )}
      </CardContent>
    </Card>
  )
}
