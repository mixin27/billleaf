"use client"

import { Notification03Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { InboxNotification } from "@workspace/contracts"
import { Button } from "@workspace/ui/components/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components/popover"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { cn } from "@workspace/ui/lib/utils"
import { useRouter } from "next/navigation"
import * as React from "react"
import { toast } from "sonner"

import { errorMessage } from "@/lib/api"

import {
  useInbox,
  useMarkAllRead,
  useMarkRead,
  useUnreadCount,
} from "../api/queries"
import { webHref } from "../lib/paths"

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" })

/** "5 minutes ago", "yesterday"; a date after a week. */
export function ago(iso: string, now = Date.now()) {
  const s = Math.round((new Date(iso).getTime() - now) / 1000)
  const abs = Math.abs(s)
  if (abs < 60) return rtf.format(0, "second")
  if (abs < 3600) return rtf.format(Math.round(s / 60), "minute")
  if (abs < 86_400) return rtf.format(Math.round(s / 3600), "hour")
  if (abs < 7 * 86_400) return rtf.format(Math.round(s / 86_400), "day")
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
    new Date(iso)
  )
}

function Item({
  n,
  onOpen,
}: {
  n: InboxNotification
  onOpen: (n: InboxNotification) => void
}) {
  const unread = !n.readAt
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(n)}
        className="flex w-full gap-2 rounded-md px-2 py-2 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
      >
        <span
          aria-hidden
          className={cn(
            "mt-1.5 size-2 shrink-0 rounded-full",
            unread ? "bg-primary" : "bg-transparent"
          )}
        />
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              "block text-sm",
              unread ? "font-medium" : "text-muted-foreground"
            )}
          >
            {n.title}
            {unread ? <span className="sr-only"> (unread)</span> : null}
          </span>
          {n.body ? (
            <span className="line-clamp-2 block text-xs text-muted-foreground">
              {n.body}
            </span>
          ) : null}
          <span className="mt-0.5 block text-xs text-muted-foreground">
            {n.workspace ? `${n.workspace.name} · ` : "Billleaf · "}
            {ago(n.createdAt)}
          </span>
        </span>
      </button>
    </li>
  )
}

/**
 * The bell in the top bar: your unread count, and your notifications from
 * every workspace. Clicking one marks it read and opens what it's about
 * (switching workspace when it's another one's).
 */
export function NotificationBell() {
  const [open, setOpen] = React.useState(false)
  const unread = useUnreadCount().data?.unread ?? 0
  const inbox = useInbox(open)
  const markRead = useMarkRead()
  const markAll = useMarkAllRead()
  const router = useRouter()
  const items = inbox.data?.pages.flatMap((p) => p.items) ?? []

  const openItem = (n: InboxNotification) => {
    if (!n.readAt)
      markRead.mutate(n.id, {
        onError: (e) => toast.error(errorMessage(e)),
      })
    const href = webHref(n)
    if (href) {
      setOpen(false)
      router.push(href)
    }
  }

  const label = unread
    ? `Notifications, ${unread} unread`
    : "Notifications, none unread"
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="relative size-8"
            aria-label={label}
          />
        }
      >
        <HugeiconsIcon icon={Notification03Icon} strokeWidth={1.8} />
        {unread ? (
          <span
            aria-hidden
            className="absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-none font-semibold text-primary-foreground tabular-nums"
          >
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(24rem,calc(100vw-1rem))] p-0"
      >
        <div className="flex items-center justify-between border-b px-3 py-2">
          <p className="text-sm font-semibold">Notifications</p>
          <Button
            variant="ghost"
            size="sm"
            disabled={!unread || markAll.isPending}
            onClick={() =>
              markAll.mutate(undefined, {
                onError: (e) => toast.error(errorMessage(e)),
              })
            }
          >
            Mark all read
          </Button>
        </div>
        <div className="max-h-[min(28rem,70vh)] overflow-y-auto p-1">
          {inbox.isPending ? (
            <div className="flex flex-col gap-2 p-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : inbox.error ? (
            <p className="p-3 text-sm text-destructive">
              {inbox.error.message}
            </p>
          ) : items.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">
              Nothing yet. Accepted quotes, signed contracts, payments and
              timesheets show up here.
            </p>
          ) : (
            <ul aria-label="Notifications">
              {items.map((n) => (
                <Item key={n.id} n={n} onOpen={openItem} />
              ))}
            </ul>
          )}
          {inbox.hasNextPage ? (
            <Button
              variant="ghost"
              size="sm"
              className="w-full"
              disabled={inbox.isFetchingNextPage}
              onClick={() => void inbox.fetchNextPage()}
            >
              Show older
            </Button>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  )
}
