"use client"

import {
  type Notice,
  type NoticeKind,
  type NoticeState,
  NOTICE_KINDS,
  type SaveNoticeInput,
} from "@workspace/contracts"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog"
import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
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
import { Skeleton } from "@workspace/ui/components/skeleton"
import { Textarea } from "@workspace/ui/components/textarea"
import Link from "next/link"
import * as React from "react"
import { toast } from "sonner"

import { Field } from "@/components/form/field"
import { PageHeader } from "@/components/page-header"
import { ApiError, errorMessage } from "@/lib/api"

import {
  useDeleteNotice,
  useEndNotice,
  useMaintenance,
  useNotices,
  useSaveNotice,
  useSetMaintenance,
} from "../api/notices"

const onError = (e: unknown) => toast.error(errorMessage(e))

const when = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(iso))
    : null

/** ISO → the value a datetime-local input wants (local time). */
function toLocalInput(iso: string | null | undefined) {
  if (!iso) return ""
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null)

const STATE: Record<
  NoticeState,
  { label: string; variant: "default" | "secondary" | "outline" }
> = {
  showing: { label: "Showing", variant: "default" },
  upcoming: { label: "Upcoming", variant: "secondary" },
  ended: { label: "Ended", variant: "outline" },
}

/** "Also email users": PR 2's editor with an announcement filled in. */
function emailHref(n: Notice) {
  const lines = [n.body ?? ""]
  const span = [when(n.startsAt), when(n.endsAt)].filter(Boolean).join(" – ")
  if (span)
    lines.push(
      `**When:** ${span} (${Intl.DateTimeFormat().resolvedOptions().timeZone})`
    )
  if (n.linkUrl) lines.push(`[Details](${n.linkUrl})`)
  const q = new URLSearchParams({
    subject: n.title,
    body: lines.filter(Boolean).join("\n\n"),
  })
  return `/admin/emails/new?${q}`
}

export function AdminNotices() {
  const q = useNotices()
  const [editing, setEditing] = React.useState<Notice | "new" | null>(null)
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Notices"
        description="Banners everyone sees in the app, the client portal, the website and the mobile app. And maintenance mode."
        actions={<Button onClick={() => setEditing("new")}>New notice</Button>}
      />
      <MaintenanceCard />
      <Card>
        <CardHeader>
          <CardTitle>Banners</CardTitle>
          <CardDescription>
            Incidents come first and can&apos;t be dismissed. Post incidents on
            the status page too.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {q.isPending ? (
            <div className="flex flex-col gap-2 p-4">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          ) : !q.data?.items.length ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">
              No notices yet.
            </p>
          ) : (
            <ul className="divide-y border-t">
              {q.data.items.map((n) => (
                <NoticeRow key={n.id} n={n} onEdit={() => setEditing(n)} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      {editing ? (
        <NoticeDialog
          notice={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  )
}

function NoticeRow({ n, onEdit }: { n: Notice; onEdit: () => void }) {
  const end = useEndNotice()
  const remove = useDeleteNotice()
  const [confirmDelete, setConfirmDelete] = React.useState(false)
  const shown =
    n.state === "upcoming"
      ? `shows from ${when(n.showFrom)}`
      : n.endsAt
        ? `${n.state === "ended" ? "ended" : "until"} ${when(n.endsAt)}`
        : "until ended"
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{n.title}</p>
        <p className="truncate text-xs text-muted-foreground">
          {NOTICE_KINDS[n.kind].label} · {shown}
          {n.createdBy ? ` · by ${n.createdBy.name || n.createdBy.email}` : ""}
        </p>
      </div>
      <Badge variant={STATE[n.state].variant}>{STATE[n.state].label}</Badge>
      <div className="flex gap-1">
        <Button
          size="sm"
          variant="ghost"
          nativeButton={false}
          render={<Link href={emailHref(n)} />}
        >
          Email users
        </Button>
        <Button size="sm" variant="ghost" onClick={onEdit}>
          Edit
        </Button>
        {n.state !== "ended" ? (
          <Button
            size="sm"
            variant="outline"
            disabled={end.isPending}
            onClick={() =>
              end.mutate(n.id, {
                onSuccess: () => toast.success("Notice ended"),
                onError,
              })
            }
          >
            End now
          </Button>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setConfirmDelete(true)}
          >
            Delete
          </Button>
        )}
      </div>
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this notice?</AlertDialogTitle>
            <AlertDialogDescription>
              “{n.title}” is removed from this list. The audit log keeps a
              record.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => remove.mutate(n.id, { onError })}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  )
}

interface Draft {
  kind: NoticeKind
  title: string
  body: string
  linkUrl: string
  startsAt: string
  endsAt: string
  showFrom: string
  dismissible: boolean
  alsoPush: boolean
}

function NoticeDialog({
  notice,
  onClose,
}: {
  notice?: Notice
  onClose: () => void
}) {
  const [d, setD] = React.useState<Draft>(() => ({
    kind: notice?.kind ?? "maintenance",
    title: notice?.title ?? "",
    body: notice?.body ?? "",
    linkUrl: notice?.linkUrl ?? "",
    startsAt: toLocalInput(notice?.startsAt),
    endsAt: toLocalInput(notice?.endsAt),
    showFrom: notice ? toLocalInput(notice.showFrom) : "",
    dismissible: notice?.dismissible ?? true,
    alsoPush: false,
  }))
  /** Only new maintenance and incident notices can go out as a push. */
  const canPush = !notice && d.kind !== "info"
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) =>
    setD((x) => ({ ...x, [k]: v }))
  const save = useSaveNotice()
  const errors = save.error instanceof ApiError ? save.error.fieldErrors : {}

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const body: SaveNoticeInput = {
      kind: d.kind,
      title: d.title,
      body: d.body || null,
      linkUrl: d.linkUrl || null,
      startsAt: fromLocalInput(d.startsAt),
      endsAt: fromLocalInput(d.endsAt),
      showFrom: fromLocalInput(d.showFrom),
      dismissible: d.kind === "incident" ? false : d.dismissible,
      ...(canPush && d.alsoPush ? { alsoPush: true } : {}),
    }
    save.mutate(
      { id: notice?.id, body },
      {
        onSuccess: () => {
          toast.success(
            notice
              ? "Notice saved"
              : body.alsoPush
                ? "Notice created; the push goes out when it starts showing"
                : "Notice created"
          )
          onClose()
        },
        onError,
      }
    )
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{notice ? "Edit notice" : "New notice"}</DialogTitle>
            <DialogDescription>
              Times are in your time zone; everyone sees them in theirs.
            </DialogDescription>
          </DialogHeader>
          <Field label="Kind" hint={NOTICE_KINDS[d.kind].description}>
            <Select
              value={d.kind}
              onValueChange={(v) => v && set("kind", v as NoticeKind)}
            >
              <SelectTrigger aria-label="Kind">
                <SelectValue>
                  {(v: NoticeKind) => NOTICE_KINDS[v].label}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(NOTICE_KINDS) as NoticeKind[]).map((k) => (
                  <SelectItem key={k} value={k}>
                    {NOTICE_KINDS[k].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Title" htmlFor="nt-title" error={errors.title}>
            <Input
              id="nt-title"
              value={d.title}
              maxLength={140}
              placeholder="Planned maintenance on Sunday"
              onChange={(e) => set("title", e.target.value)}
              required
            />
          </Field>
          <Field
            label="Details (optional)"
            htmlFor="nt-body"
            error={errors.body}
          >
            <Textarea
              id="nt-body"
              value={d.body}
              maxLength={500}
              rows={2}
              placeholder="Billleaf will be unavailable for about 30 minutes."
              onChange={(e) => set("body", e.target.value)}
            />
          </Field>
          <Field
            label="Link (optional)"
            htmlFor="nt-link"
            hint="Usually the status page."
            error={errors.linkUrl}
          >
            <Input
              id="nt-link"
              type="url"
              value={d.linkUrl}
              placeholder="https://status.billleaf.com"
              onChange={(e) => set("linkUrl", e.target.value)}
            />
          </Field>
          {d.kind === "maintenance" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Maintenance starts" htmlFor="nt-start">
                <Input
                  id="nt-start"
                  type="datetime-local"
                  value={d.startsAt}
                  onChange={(e) => set("startsAt", e.target.value)}
                />
              </Field>
              <Field
                label="Banner ends"
                htmlFor="nt-end"
                error={errors.endsAt}
                hint="Usually when the work is done."
              >
                <Input
                  id="nt-end"
                  type="datetime-local"
                  value={d.endsAt}
                  onChange={(e) => set("endsAt", e.target.value)}
                />
              </Field>
            </div>
          ) : (
            <Field
              label="Banner ends (optional)"
              htmlFor="nt-end"
              error={errors.endsAt}
              hint="Empty: shown until you end it."
            >
              <Input
                id="nt-end"
                type="datetime-local"
                value={d.endsAt}
                onChange={(e) => set("endsAt", e.target.value)}
              />
            </Field>
          )}
          <Field
            label="Show from (optional)"
            htmlFor="nt-from"
            hint="Empty: right away."
          >
            <Input
              id="nt-from"
              type="datetime-local"
              value={d.showFrom}
              onChange={(e) => set("showFrom", e.target.value)}
            />
          </Field>
          {d.kind !== "incident" ? (
            <Label className="flex items-center gap-2 font-normal">
              <Checkbox
                checked={d.dismissible}
                onCheckedChange={(c) => set("dismissible", Boolean(c))}
              />
              People can dismiss it
            </Label>
          ) : null}
          {canPush ? (
            <Label className="flex items-start gap-2 font-normal">
              <Checkbox
                className="mt-0.5"
                checked={d.alsoPush}
                onCheckedChange={(c) => set("alsoPush", Boolean(c))}
              />
              <span>
                Also send as a push
                <span className="block text-xs text-muted-foreground">
                  To everyone&apos;s phones and bell, when it starts showing.
                  See it in Notifications → Announcements.
                </span>
              </span>
            </Label>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {notice ? "Save" : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function MaintenanceCard() {
  const q = useMaintenance()
  const set = useSetMaintenance()
  const [message, setMessage] = React.useState("")
  const [until, setUntil] = React.useState("")
  const [confirm, setConfirm] = React.useState(false)
  const on = q.data?.on ?? false

  React.useEffect(() => {
    if (q.data) {
      setMessage(q.data.message ?? "")
      setUntil(toLocalInput(q.data.until))
    }
  }, [q.data])

  const apply = (next: boolean) =>
    set.mutate(
      {
        on: next,
        message: next ? message || null : null,
        until: next ? fromLocalInput(until) : null,
      },
      {
        onSuccess: () =>
          toast.success(
            next ? "Maintenance mode is on" : "Maintenance mode is off"
          ),
        onError,
      }
    )

  return (
    <Card className={on ? "border-amber-400 dark:border-amber-700" : undefined}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Maintenance mode
          {q.data ? (
            <Badge variant={on ? "destructive" : "outline"}>
              {on ? "On" : "Off"}
            </Badge>
          ) : null}
        </CardTitle>
        <CardDescription>
          While on, the API answers “down for maintenance” to everyone except
          platform admins, and the apps show a maintenance screen that checks
          again every 30 seconds.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {q.isPending ? (
          <Skeleton className="h-24" />
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
              <Field
                label="Message (optional)"
                htmlFor="mm-message"
                hint="Empty: “Billleaf is down for maintenance. We'll be back shortly.”"
              >
                <Input
                  id="mm-message"
                  value={message}
                  maxLength={300}
                  onChange={(e) => setMessage(e.target.value)}
                />
              </Field>
              <Field label="Back by (optional)" htmlFor="mm-until">
                <Input
                  id="mm-until"
                  type="datetime-local"
                  value={until}
                  onChange={(e) => setUntil(e.target.value)}
                />
              </Field>
            </div>
            <div className="flex flex-wrap gap-2">
              {on ? (
                <>
                  <Button disabled={set.isPending} onClick={() => apply(false)}>
                    Turn off
                  </Button>
                  <Button
                    variant="outline"
                    disabled={set.isPending}
                    onClick={() => apply(true)}
                  >
                    Update message
                  </Button>
                </>
              ) : (
                <Button
                  variant="destructive"
                  disabled={set.isPending}
                  onClick={() => setConfirm(true)}
                >
                  Turn on maintenance mode
                </Button>
              )}
            </div>
          </>
        )}
      </CardContent>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Turn on maintenance mode?</AlertDialogTitle>
            <AlertDialogDescription>
              Everyone but platform admins loses access to Billleaf (web,
              portal, mobile and the public API) until you turn it off. Work
              that&apos;s in progress in open tabs can&apos;t be saved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => apply(true)}
            >
              Turn on
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
