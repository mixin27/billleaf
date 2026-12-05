"use client"

import {
  type Broadcast,
  type BroadcastAudience,
  type BroadcastKind,
  type BroadcastStatus,
  BROADCAST_KINDS,
  BROADCAST_MAX_EMAILS,
  type BroadcastChannel,
  type PlanKey,
  PUSH_BODY_MAX,
  PUSH_LINKS,
  PUSH_TITLE_MAX,
  type PushLink,
  type SaveBroadcastInput,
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
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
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
import { Tabs, TabsList, TabsTrigger } from "@workspace/ui/components/tabs"
import { Textarea } from "@workspace/ui/components/textarea"
import Link from "next/link"
import { useRouter } from "next/navigation"
import * as React from "react"
import { toast } from "sonner"

import { Field } from "@/components/form/field"
import { PageHeader } from "@/components/page-header"
import { errorMessage } from "@/lib/api"

import {
  useAudienceCount,
  useBroadcast,
  useBroadcastPreview,
  useBroadcastRecipients,
  useBroadcasts,
  useCancelBroadcast,
  useDeleteBroadcast,
  useRetryBroadcast,
  useSaveBroadcast,
  useSendBroadcast,
  useTestBroadcast,
} from "../api/broadcasts"

const onError = (e: unknown) => toast.error(errorMessage(e))

const when = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(iso))
    : "—"

const STATUS: Record<
  BroadcastStatus,
  {
    label: string
    variant: "default" | "secondary" | "outline" | "destructive"
  }
> = {
  draft: { label: "Draft", variant: "outline" },
  scheduled: { label: "Scheduled", variant: "secondary" },
  sending: { label: "Sending", variant: "default" },
  sent: { label: "Sent", variant: "secondary" },
  cancelled: { label: "Cancelled", variant: "destructive" },
}

const AUDIENCES = {
  all: "Everyone",
  owners: "Workspace owners",
  plan: "Owners on a plan",
  workspaces: "Members of workspaces",
  emails: "Specific people",
} as const
type AudienceType = keyof typeof AUDIENCES
const PLANS: Record<PlanKey, string> = {
  free: "Free",
  pro: "Pro",
  team: "Team",
}

function audienceLabel(a: BroadcastAudience) {
  if (a.type === "plan") return `Owners on ${PLANS[a.plan]}`
  if (a.type === "emails")
    return `${a.emails.length} ${a.emails.length === 1 ? "person" : "people"}`
  if (a.type === "workspaces")
    return a.slugs.length === 1
      ? `Members of ${a.slugs[0]}`
      : `Members of ${a.slugs.length} workspaces`
  return AUDIENCES[a.type]
}

/** Where a channel's broadcasts live in the admin portal. */
const baseOf = (channel: BroadcastChannel) =>
  channel === "push" ? "/admin/notifications/announcements" : "/admin/emails"

const NO_LINK = "none"
const LINKS = { ...PUSH_LINKS, [NO_LINK]: "Nothing (just opens the app)" }
type LinkChoice = PushLink | typeof NO_LINK

/** Waits until `value` has stopped changing for `ms`. */
function useDebounced<T>(value: T, ms = 400): T {
  const [v, setV] = React.useState(value)
  React.useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

// ── List ─────────────────────────────────────────────────────────────────

export function AdminEmails() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Emails"
        description="Announcements to users, and product news to those who opted in."
        actions={
          <Button render={<Link href="/admin/emails/new" />}>New email</Button>
        }
      />
      <BroadcastList channel="email" />
    </div>
  )
}

/** Admin → Notifications → Announcements: push broadcasts. */
export function AdminAnnouncements() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-4">
        <p className="text-sm text-muted-foreground">
          A push to people&apos;s phones that also lands in their bell. Service
          announcements reach everyone; product news only those who turned
          &ldquo;News from Billleaf&rdquo; on.
        </p>
        <Button render={<Link href="/admin/notifications/announcements/new" />}>
          New announcement
        </Button>
      </div>
      <BroadcastList channel="push" />
    </div>
  )
}

function BroadcastList({ channel }: { channel: BroadcastChannel }) {
  const q = useBroadcasts()
  const items = q.data?.items.filter((b) => b.channel === channel)
  const reach = (b: Broadcast) =>
    b.pushReport
      ? `${b.pushReport.inbox.toLocaleString()} in the bell · ${b.pushReport.opened.toLocaleString()} opened`
      : b.counts.total
        ? `${b.counts.sent}/${b.counts.total} sent${b.counts.failed ? ` · ${b.counts.failed} failed` : ""}`
        : null
  return (
    <Card>
      <CardContent className="p-0">
        {q.isPending ? (
          <div className="flex flex-col gap-2 p-4">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        ) : !items?.length ? (
          <p className="p-6 text-sm text-muted-foreground">
            {channel === "push"
              ? "No announcements yet. Send one to tell app users about maintenance or what's new."
              : "No emails yet. Write one to tell users about maintenance, a policy change or what's new."}
          </p>
        ) : (
          <ul className="divide-y">
            {items.map((b) => (
              <li key={b.id}>
                <Link
                  href={`${baseOf(channel)}/${b.id}`}
                  className="flex items-center gap-4 px-4 py-3 hover:bg-muted/50"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{b.subject}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {BROADCAST_KINDS[b.kind].label} ·{" "}
                      {audienceLabel(b.audience)} ·{" "}
                      {b.status === "scheduled"
                        ? `for ${when(b.scheduledAt)}`
                        : b.sentAt
                          ? when(b.sentAt)
                          : `edited ${when(b.updatedAt)}`}
                    </p>
                  </div>
                  {reach(b) ? (
                    <span className="hidden text-sm text-muted-foreground tabular-nums sm:block">
                      {reach(b)}
                    </span>
                  ) : null}
                  <Badge variant={STATUS[b.status].variant}>
                    {STATUS[b.status].label}
                  </Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

// ── One email: editor for drafts, report for the rest ────────────────────

export function AdminEmail({
  id,
  channel = "email",
  prefill,
}: {
  id?: string
  /** For a new one: an email, or a push announcement. */
  channel?: BroadcastChannel
  /** A new announcement's subject and body (from Admin › Notices). */
  prefill?: { subject?: string; bodyMd?: string }
}) {
  const q = useBroadcast(id)
  if (id && q.isPending) return <Skeleton className="h-96" />
  if (id && q.isError)
    return <p className="text-sm text-destructive">{errorMessage(q.error)}</p>
  const b = q.data
  if (b && b.status !== "draft")
    return b.channel === "push" ? <PushReport b={b} /> : <EmailReport b={b} />
  return (
    <EmailEditor
      key={b?.id ?? "new"}
      saved={b}
      channel={b?.channel ?? channel}
      prefill={prefill}
    />
  )
}

interface Draft {
  kind: BroadcastKind
  subject: string
  preheader: string
  bodyMd: string
  ctaLabel: string
  ctaUrl: string
  audienceType: AudienceType
  plan: PlanKey
  emails: string
  slugs: string
  channel: BroadcastChannel
  link: LinkChoice
}

function toDraft(b?: Broadcast, channel: BroadcastChannel = "email"): Draft {
  const a = b?.audience
  const push = (b?.channel ?? channel) === "push"
  return {
    channel: b?.channel ?? channel,
    link: b ? (b.pushPath ?? NO_LINK) : push ? "/" : NO_LINK,
    slugs: a?.type === "workspaces" ? a.slugs.join("\n") : "",
    kind: b?.kind ?? "announcement",
    subject: b?.subject ?? "",
    preheader: b?.preheader ?? "",
    bodyMd: b?.bodyMd ?? "",
    ctaLabel: b?.ctaLabel ?? "",
    ctaUrl: b?.ctaUrl ?? "",
    audienceType: a?.type ?? "all",
    plan: a?.type === "plan" ? a.plan : "pro",
    emails: a?.type === "emails" ? a.emails.join("\n") : "",
  }
}

const parseEmails = (s: string) => [
  ...new Set(
    s
      .split(/[\s,;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter((e) => e.includes("@"))
  ),
]

const parseSlugs = (s: string) => [
  ...new Set(
    s
      .split(/[\s,;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean)
  ),
]

function audienceOf(d: Draft): BroadcastAudience | null {
  if (d.audienceType === "plan") return { type: "plan", plan: d.plan }
  if (d.audienceType === "workspaces") {
    const slugs = parseSlugs(d.slugs)
    return slugs.length && slugs.length <= 100
      ? { type: "workspaces", slugs }
      : null
  }
  if (d.audienceType === "emails") {
    const emails = parseEmails(d.emails)
    return emails.length && emails.length <= BROADCAST_MAX_EMAILS
      ? { type: "emails", emails }
      : null
  }
  return { type: d.audienceType }
}

function bodyOf(d: Draft): SaveBroadcastInput | null {
  const audience = audienceOf(d)
  if (!audience) return null
  if (d.channel === "push")
    return {
      kind: d.kind,
      channel: "push",
      subject: d.subject.trim(),
      bodyMd: d.bodyMd.trim(),
      preheader: null,
      ctaLabel: null,
      ctaUrl: null,
      pushPath: d.link === NO_LINK ? null : d.link,
      audience,
    }
  return {
    kind: d.kind,
    channel: "email",
    subject: d.subject.trim(),
    preheader: d.preheader.trim() || null,
    bodyMd: d.bodyMd,
    ctaLabel: d.ctaLabel.trim() || null,
    ctaUrl: d.ctaUrl.trim() || null,
    audience,
  }
}

function EmailEditor({
  saved,
  channel,
  prefill,
}: {
  saved?: Broadcast
  channel: BroadcastChannel
  prefill?: { subject?: string; bodyMd?: string }
}) {
  const router = useRouter()
  const push = channel === "push"
  const base = baseOf(channel)
  const [d, setD] = React.useState<Draft>(() => ({
    ...toDraft(saved, channel),
    ...(saved ? {} : prefill),
  }))
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) =>
    setD((x) => ({ ...x, [k]: v }))
  const save = useSaveBroadcast()
  const test = useTestBroadcast()
  const remove = useDeleteBroadcast()
  const [sending, setSending] = React.useState(false)
  const [deleting, setDeleting] = React.useState(false)

  const body = bodyOf(d)
  const debounced = useDebounced(body)
  const audience = audienceOf(d)
  const count = useAudienceCount(
    useDebounced(audience ? { kind: d.kind, channel, audience } : null)
  )
  const preview = useBroadcastPreview(
    !push && debounced && debounced.subject && debounced.bodyMd.trim()
      ? debounced
      : null
  )
  const dirty = JSON.stringify(toDraft(saved, channel)) !== JSON.stringify(d)
  const tooLong =
    push &&
    (d.subject.trim().length > PUSH_TITLE_MAX ||
      d.bodyMd.trim().length > PUSH_BODY_MAX)

  /** Saves when needed; returns the saved email's id. */
  const persist = async (): Promise<string | null> => {
    if (!body) {
      toast.error(
        d.audienceType === "workspaces"
          ? "Add at least one workspace (up to 100)"
          : "Add at least one email address to send to"
      )
      return null
    }
    if (saved && !dirty) return saved.id
    try {
      const b = await save.mutateAsync({ id: saved?.id, body })
      if (!saved) router.replace(`${base}/${b.id}`)
      return b.id
    } catch (e) {
      onError(e)
      return null
    }
  }

  const reach = count.data
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={
          push
            ? saved
              ? "Edit announcement"
              : "New announcement"
            : saved
              ? "Edit email"
              : "New email"
        }
        breadcrumb={saved?.subject ?? (push ? "New announcement" : "New email")}
        description={
          push
            ? "A push notification to the apps; it also lands in everyone's bell on the web and in the app."
            : "Write it in Markdown; the preview shows it in Billleaf's email layout."
        }
        actions={
          <>
            {saved ? (
              <Button variant="ghost" onClick={() => setDeleting(true)}>
                Delete
              </Button>
            ) : null}
            <Button
              variant="outline"
              disabled={save.isPending || tooLong}
              onClick={async () => {
                if (await persist()) toast.success("Draft saved")
              }}
            >
              Save draft
            </Button>
            <Button
              variant="outline"
              disabled={save.isPending || test.isPending || tooLong}
              onClick={async () => {
                const id = await persist()
                if (!id) return
                // Not mutate's callbacks: saving a new email navigates to
                // its page, which unmounts this editor before they'd run.
                try {
                  await test.mutateAsync(id)
                  toast.success(
                    push
                      ? "Test sent to your phones"
                      : "Test sent to your email"
                  )
                } catch (e) {
                  onError(e)
                }
              }}
            >
              {push ? "Send to my devices" : "Send me a test"}
            </Button>
            <Button
              disabled={save.isPending || !reach?.count || tooLong}
              onClick={async () => {
                if (await persist()) setSending(true)
              }}
            >
              Send…
            </Button>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <Field
            label="Kind"
            htmlFor="bc-kind"
            hint={BROADCAST_KINDS[d.kind].description}
          >
            <Select
              items={Object.fromEntries(
                Object.entries(BROADCAST_KINDS).map(([k, v]) => [k, v.label])
              )}
              value={d.kind}
              onValueChange={(v) => v && set("kind", v as BroadcastKind)}
            >
              <SelectTrigger id="bc-kind" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(BROADCAST_KINDS) as BroadcastKind[]).map((k) => (
                  <SelectItem key={k} value={k}>
                    {BROADCAST_KINDS[k].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="To" htmlFor="bc-audience">
              <Select
                items={AUDIENCES}
                value={d.audienceType}
                onValueChange={(v) =>
                  v && set("audienceType", v as AudienceType)
                }
              >
                <SelectTrigger id="bc-audience" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(AUDIENCES) as AudienceType[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {AUDIENCES[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {d.audienceType === "plan" ? (
              <Field label="Plan" htmlFor="bc-plan">
                <Select
                  items={PLANS}
                  value={d.plan}
                  onValueChange={(v) => v && set("plan", v as PlanKey)}
                >
                  <SelectTrigger id="bc-plan" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(PLANS) as PlanKey[]).map((k) => (
                      <SelectItem key={k} value={k}>
                        {PLANS[k]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            ) : null}
          </div>
          {d.audienceType === "workspaces" ? (
            <Field
              label="Workspaces"
              htmlFor="bc-slugs"
              hint="Their slugs (as in the web address), one per line or separated by commas. Up to 100."
            >
              <Textarea
                id="bc-slugs"
                rows={3}
                value={d.slugs}
                onChange={(e) => set("slugs", e.target.value)}
              />
            </Field>
          ) : null}
          {d.audienceType === "emails" ? (
            <Field
              label="Email addresses"
              htmlFor="bc-emails"
              hint={`One per line, or separated by commas. Up to ${BROADCAST_MAX_EMAILS}; only people with a Billleaf account.`}
            >
              <Textarea
                id="bc-emails"
                rows={4}
                value={d.emails}
                onChange={(e) => set("emails", e.target.value)}
              />
            </Field>
          ) : null}
          <AudienceSummary
            kind={d.kind}
            channel={channel}
            loading={count.isFetching}
            count={reach?.count}
            withPhone={reach?.withPhone ?? null}
            unknown={reach?.unknownEmails ?? []}
            unknownWorkspaces={reach?.unknownWorkspaces ?? []}
            excluded={reach?.excludedEmails ?? []}
          />
          {push ? (
            <PushFields d={d} set={set} />
          ) : (
            <EmailFields d={d} set={set} />
          )}
        </div>
        {push ? (
          <PushPreview title={d.subject} body={d.bodyMd} />
        ) : (
          <EmailPreview
            subject={preview.data?.subject}
            html={preview.data?.html}
            error={preview.isError ? errorMessage(preview.error) : null}
          />
        )}
      </div>
      {saved ? (
        <SendDialog
          open={sending}
          onOpenChange={setSending}
          id={saved.id}
          count={reach?.count ?? 0}
          kind={d.kind}
          channel={channel}
        />
      ) : null}
      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this draft?</AlertDialogTitle>
            <AlertDialogDescription>
              It hasn&apos;t been sent, so nobody will notice.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                saved &&
                remove.mutate(saved.id, {
                  onSuccess: () => {
                    toast.success("Draft deleted")
                    router.push(
                      push ? "/admin/notifications?tab=announcements" : base
                    )
                  },
                  onError,
                })
              }
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

type SetDraft = <K extends keyof Draft>(k: K, v: Draft[K]) => void

function Counter({ n, max }: { n: number; max: number }) {
  return (
    <span
      className={n > max ? "text-destructive tabular-nums" : "tabular-nums"}
    >
      {n}/{max}
    </span>
  )
}

function PushFields({ d, set }: { d: Draft; set: SetDraft }) {
  const title = d.subject.trim().length
  const text = d.bodyMd.trim().length
  return (
    <>
      <Field
        label="Title"
        htmlFor="bc-subject"
        hint={<Counter n={title} max={PUSH_TITLE_MAX} />}
      >
        <Input
          id="bc-subject"
          value={d.subject}
          onChange={(e) => set("subject", e.target.value)}
        />
      </Field>
      <Field
        label="Text"
        htmlFor="bc-body"
        hint={
          <>
            Plain text: phones don&apos;t show formatting.{" "}
            <Counter n={text} max={PUSH_BODY_MAX} />
          </>
        }
      >
        <Textarea
          id="bc-body"
          rows={4}
          value={d.bodyMd}
          onChange={(e) => set("bodyMd", e.target.value)}
        />
      </Field>
      <Field
        label="Opens"
        htmlFor="bc-link"
        hint="Where tapping it goes in the app. On the web, the bell opens Home."
      >
        <Select
          items={LINKS}
          value={d.link}
          onValueChange={(v) => v && set("link", v as LinkChoice)}
        >
          <SelectTrigger id="bc-link" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(LINKS) as LinkChoice[]).map((k) => (
              <SelectItem key={k} value={k}>
                {LINKS[k]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    </>
  )
}

function EmailFields({ d, set }: { d: Draft; set: SetDraft }) {
  return (
    <>
      <Field label="Subject" htmlFor="bc-subject">
        <Input
          id="bc-subject"
          maxLength={150}
          value={d.subject}
          onChange={(e) => set("subject", e.target.value)}
        />
      </Field>
      <Field
        label="Preview text"
        htmlFor="bc-preheader"
        hint="Shown after the subject in most inboxes. Optional."
      >
        <Input
          id="bc-preheader"
          maxLength={150}
          value={d.preheader}
          onChange={(e) => set("preheader", e.target.value)}
        />
      </Field>
      <Field
        label="Message"
        htmlFor="bc-body"
        hint="Markdown: **bold**, _italic_, [links](https://…), lists and # headings."
      >
        <Textarea
          id="bc-body"
          rows={14}
          className="font-mono text-sm"
          value={d.bodyMd}
          onChange={(e) => set("bodyMd", e.target.value)}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Button label" htmlFor="bc-cta-label" hint="Optional.">
          <Input
            id="bc-cta-label"
            maxLength={40}
            value={d.ctaLabel}
            onChange={(e) => set("ctaLabel", e.target.value)}
          />
        </Field>
        <Field label="Button link" htmlFor="bc-cta-url">
          <Input
            id="bc-cta-url"
            type="url"
            placeholder="https://billleaf.com/…"
            value={d.ctaUrl}
            onChange={(e) => set("ctaUrl", e.target.value)}
          />
        </Field>
      </div>
    </>
  )
}

function AudienceSummary({
  kind,
  channel = "email",
  loading,
  count,
  withPhone = null,
  unknown,
  unknownWorkspaces = [],
  excluded,
}: {
  kind: BroadcastKind
  channel?: BroadcastChannel
  loading: boolean
  count: number | undefined
  withPhone?: number | null
  unknown: string[]
  unknownWorkspaces?: string[]
  excluded: string[]
}) {
  const push = channel === "push"
  return (
    <div className="rounded-lg border bg-muted/40 p-3 text-sm">
      <p>
        {count === undefined ? (
          "Counting…"
        ) : (
          <>
            Reaches{" "}
            <strong className="tabular-nums">
              {count.toLocaleString()} {count === 1 ? "person" : "people"}
            </strong>
            {loading ? "…" : null}
            {push && withPhone !== null
              ? ` · ${withPhone.toLocaleString()} with the app on a phone`
              : null}
          </>
        )}
      </p>
      <p className="text-xs text-muted-foreground">
        {push
          ? kind === "marketing"
            ? "Only people who turned on “News from Billleaf” in their notification settings. Everyone reached sees it in their bell; those with the app also get the push."
            : "Everyone in the audience who isn't banned. They all see it in their bell; those with the app also get the push."
          : kind === "marketing"
            ? "Only people who opted in to product news, with a verified email and not banned."
            : "Everyone in the audience with a verified email who isn't banned."}
      </p>
      {unknownWorkspaces.length ? (
        <p className="mt-2 text-xs text-destructive">
          No such workspace: {unknownWorkspaces.slice(0, 10).join(", ")}
          {unknownWorkspaces.length > 10
            ? ` and ${unknownWorkspaces.length - 10} more`
            : ""}
        </p>
      ) : null}
      {unknown.length ? (
        <p className="mt-2 text-xs text-destructive">
          No account: {unknown.slice(0, 10).join(", ")}
          {unknown.length > 10 ? ` and ${unknown.length - 10} more` : ""}
        </p>
      ) : null}
      {excluded.length ? (
        <p className="mt-1 text-xs text-muted-foreground">
          Left out ({kind === "marketing" ? "not opted in, " : ""}
          {push ? "" : "unverified or "}banned):{" "}
          {excluded.slice(0, 10).join(", ")}
          {excluded.length > 10 ? ` and ${excluded.length - 10} more` : ""}
        </p>
      ) : null}
    </div>
  )
}

function EmailPreview({
  subject,
  html,
  error,
}: {
  subject?: string
  html?: string
  error?: string | null
}) {
  return (
    <Card className="overflow-hidden lg:sticky lg:top-4 lg:self-start">
      <CardHeader className="border-b">
        <CardTitle className="text-sm font-normal text-muted-foreground">
          Subject:{" "}
          <span className="font-medium text-foreground">{subject || "—"}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {error ? (
          <p className="p-4 text-sm text-destructive">{error}</p>
        ) : html ? (
          <iframe
            title="Email preview"
            sandbox=""
            srcDoc={html}
            className="h-[640px] w-full border-0 bg-white"
          />
        ) : (
          <p className="p-4 text-sm text-muted-foreground">
            Add a subject and a message to see the preview.
          </p>
        )}
      </CardContent>
    </Card>
  )
}

/** How the push looks on a lock screen (roughly: iOS and Android alike). */
function PushPreview({ title, body }: { title: string; body: string }) {
  return (
    <Card className="overflow-hidden lg:sticky lg:top-4 lg:self-start">
      <CardHeader className="border-b">
        <CardTitle className="text-sm font-normal text-muted-foreground">
          On a phone
        </CardTitle>
      </CardHeader>
      <CardContent className="bg-gradient-to-b from-slate-700 to-slate-900 p-6">
        <div className="mx-auto flex max-w-sm items-start gap-3 rounded-2xl bg-white/85 p-3 text-slate-900 shadow-lg backdrop-blur dark:bg-white/85">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/icon-192.png"
            alt=""
            className="mt-0.5 size-9 shrink-0 rounded-lg bg-white"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <p className="truncate text-sm font-semibold">
                {title.trim() || "Title"}
              </p>
              <span className="shrink-0 text-xs text-slate-500">now</span>
            </div>
            <p className="line-clamp-4 text-sm break-words whitespace-pre-line">
              {body.trim() || "Text"}
            </p>
          </div>
        </div>
        <p className="mt-4 text-center text-xs text-slate-300">
          Lock screens show about {PUSH_TITLE_MAX} characters of the title and
          two to four lines of text.
        </p>
      </CardContent>
    </Card>
  )
}

function SendDialog({
  open,
  onOpenChange,
  id,
  count,
  kind,
  channel = "email",
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  id: string
  count: number
  kind: BroadcastKind
  channel?: BroadcastChannel
}) {
  const push = channel === "push"
  const send = useSendBroadcast()
  const [later, setLater] = React.useState(false)
  const [at, setAt] = React.useState("")
  const people = `${count.toLocaleString()} ${count === 1 ? "person" : "people"}`
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send to {people}?</DialogTitle>
          <DialogDescription>
            {push
              ? kind === "marketing"
                ? "Product news, as a push and in the bell. "
                : "A service announcement, as a push and in the bell. "
              : kind === "marketing"
                ? "Product news, with an unsubscribe link. "
                : "A service announcement. "}
            Once sent, it can&apos;t be edited or taken back.
          </DialogDescription>
        </DialogHeader>
        <Tabs
          value={later ? "later" : "now"}
          onValueChange={(v) => setLater(v === "later")}
        >
          <TabsList>
            <TabsTrigger value="now">Send now</TabsTrigger>
            <TabsTrigger value="later">Schedule</TabsTrigger>
          </TabsList>
        </Tabs>
        {later ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor="bc-at">Send at (your time)</Label>
            <Input
              id="bc-at"
              type="datetime-local"
              value={at}
              onChange={(e) => setAt(e.target.value)}
            />
          </div>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={send.isPending || (later && !at)}
            onClick={() =>
              send.mutate(
                {
                  id,
                  body: {
                    scheduledAt: later ? new Date(at).toISOString() : null,
                  },
                },
                {
                  onSuccess: () => {
                    toast.success(
                      later
                        ? push
                          ? "Announcement scheduled"
                          : "Email scheduled"
                        : "Sending…"
                    )
                    onOpenChange(false)
                  },
                  onError,
                }
              )
            }
          >
            {later ? "Schedule" : `Send to ${people}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ── Report ───────────────────────────────────────────────────────────────

const RECIPIENT_TABS = ["all", "sent", "failed", "skipped"] as const

function EmailReport({ b }: { b: Broadcast }) {
  const cancel = useCancelBroadcast()
  const retry = useRetryBroadcast()
  const [tab, setTab] = React.useState<(typeof RECIPIENT_TABS)[number]>("all")
  const live = b.status === "sending"
  const recipients = useBroadcastRecipients(
    b.id,
    tab === "all" ? {} : { status: tab },
    live
  )
  const preview = useBroadcastPreview({
    kind: b.kind,
    subject: b.subject,
    preheader: b.preheader,
    bodyMd: b.bodyMd,
    ctaLabel: b.ctaLabel,
    ctaUrl: b.ctaUrl,
    audience: b.audience,
  })
  const stats = [
    ["Recipients", b.counts.total],
    ["Sent", b.counts.sent],
    ["Waiting", b.counts.queued],
    ["Failed", b.counts.failed],
    ["Skipped", b.counts.skipped],
  ] as const
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={b.subject}
        badge={
          <Badge variant={STATUS[b.status].variant}>
            {STATUS[b.status].label}
          </Badge>
        }
        description={`${BROADCAST_KINDS[b.kind].label} to ${audienceLabel(b.audience).toLowerCase()}`}
        meta={
          <>
            {b.status === "scheduled"
              ? `Sends ${when(b.scheduledAt)}`
              : `Started ${when(b.startedAt)}`}
            {b.sentAt ? ` · finished ${when(b.sentAt)}` : ""}
            {b.createdBy ? ` · by ${b.createdBy.name}` : ""}
          </>
        }
        actions={
          <>
            {b.counts.failed && (b.status === "sent" || live) ? (
              <Button
                variant="outline"
                disabled={retry.isPending}
                onClick={() =>
                  retry.mutate(b.id, {
                    onSuccess: () => toast.success("Retrying failed emails"),
                    onError,
                  })
                }
              >
                Retry failed
              </Button>
            ) : null}
            {b.status === "scheduled" || live ? (
              <Button
                variant="outline"
                disabled={cancel.isPending}
                onClick={() =>
                  cancel.mutate(b.id, {
                    onSuccess: () =>
                      toast.success(
                        b.status === "scheduled"
                          ? "Back to draft"
                          : "Stopped: nobody else gets it"
                      ),
                    onError,
                  })
                }
              >
                {b.status === "scheduled" ? "Unschedule" : "Stop sending"}
              </Button>
            ) : null}
          </>
        }
      />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {stats.map(([label, n]) => (
          <Card key={label}>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="text-2xl font-semibold tabular-nums">
                {n.toLocaleString()}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-base">Recipients</CardTitle>
            <Tabs
              value={tab}
              onValueChange={(v) =>
                setTab(v as (typeof RECIPIENT_TABS)[number])
              }
            >
              <TabsList>
                {RECIPIENT_TABS.map((t) => (
                  <TabsTrigger key={t} value={t} className="capitalize">
                    {t}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </CardHeader>
          <CardContent className="p-0">
            {!recipients.data?.items.length ? (
              <p className="p-4 text-sm text-muted-foreground">
                {b.status === "scheduled"
                  ? "Recipients are picked when it sends."
                  : "Nobody here."}
              </p>
            ) : (
              <ul className="divide-y text-sm">
                {recipients.data.items.map((r) => (
                  <li key={r.id} className="flex items-start gap-3 px-4 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate">{r.email}</p>
                      {r.error ? (
                        <p className="truncate text-xs text-muted-foreground">
                          {r.error}
                        </p>
                      ) : null}
                    </div>
                    <span className="text-xs text-muted-foreground capitalize">
                      {r.status === "queued" ? "waiting" : r.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <EmailPreview
          subject={preview.data?.subject}
          html={preview.data?.html}
        />
      </div>
    </div>
  )
}

// ── Push report ──────────────────────────────────────────────────────────

function PushReport({ b }: { b: Broadcast }) {
  const cancel = useCancelBroadcast()
  const r = b.pushReport
  const stats = [
    ["In the bell", r?.inbox ?? 0, "Everyone reached"],
    ["Pushed", r?.pushes.sent ?? 0, "Phones it went to"],
    ["Delivered", r?.pushes.delivered ?? 0, "Confirmed by Apple or Google"],
    ["Failed", r?.pushes.failed ?? 0, "Refused, failed or gone"],
    [
      "Opened",
      r?.opened ?? 0,
      r?.inbox
        ? `${Math.round(((r?.opened ?? 0) / r.inbox) * 100)}% read it`
        : "Read in the bell or tapped",
    ],
  ] as const
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={b.subject}
        breadcrumb={b.subject}
        badge={
          <Badge variant={STATUS[b.status].variant}>
            {STATUS[b.status].label}
          </Badge>
        }
        description={`${BROADCAST_KINDS[b.kind].label} push to ${audienceLabel(b.audience).toLowerCase()}${b.pushPath ? `, opens ${PUSH_LINKS[b.pushPath]}` : ""}`}
        meta={
          <>
            {b.status === "scheduled"
              ? `Sends ${when(b.scheduledAt)}`
              : `Started ${when(b.startedAt)}`}
            {b.sentAt ? ` · finished ${when(b.sentAt)}` : ""}
            {b.createdBy ? ` · by ${b.createdBy.name}` : ""}
          </>
        }
        actions={
          b.status === "scheduled" || b.status === "sending" ? (
            <Button
              variant="outline"
              disabled={cancel.isPending}
              onClick={() =>
                cancel.mutate(b.id, {
                  onSuccess: () =>
                    toast.success(
                      b.status === "scheduled"
                        ? "Back to draft"
                        : "Stopped: nobody else gets it"
                    ),
                  onError,
                })
              }
            >
              {b.status === "scheduled" ? "Unschedule" : "Stop sending"}
            </Button>
          ) : null
        }
      />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {stats.map(([label, n, hint]) => (
          <Card key={label}>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="text-2xl font-semibold tabular-nums">
                {n.toLocaleString()}
              </p>
              <p className="text-xs text-muted-foreground">{hint}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Delivery</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm text-muted-foreground">
            <p>
              Each push shows in Admin → Notifications → Log with the result
              from Apple or Google; results arrive about 15 minutes after
              sending.
            </p>
            <Link
              href="/admin/notifications?tab=log&source=announcement"
              className="text-primary underline-offset-4 hover:underline"
            >
              See the pushes in the log
            </Link>
          </CardContent>
        </Card>
        <PushPreview title={b.subject} body={b.bodyMd} />
      </div>
    </div>
  )
}
