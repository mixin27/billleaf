"use client"

import {
  Alert02Icon,
  Cancel01Icon,
  InformationCircleIcon,
  Wrench01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { NoticeKind, PublicNotice } from "@workspace/contracts"
import { cn } from "@workspace/ui/lib/utils"
import * as React from "react"

import { usePublicStatus } from "../api/queries"
import { formatWindow } from "./when"

const DISMISSED_KEY = "billleaf:dismissed-notices"

const STYLES: Record<
  NoticeKind,
  { className: string; icon: typeof Alert02Icon }
> = {
  incident: {
    className: "bg-destructive text-white",
    icon: Alert02Icon,
  },
  maintenance: {
    className:
      "border-b border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-50",
    icon: Wrench01Icon,
  },
  info: {
    className: "border-b bg-muted text-foreground",
    icon: InformationCircleIcon,
  },
}

function readDismissed(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? "[]")
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []
  } catch {
    return []
  }
}

/**
 * Billleaf-wide notices (maintenance, incidents, news) above the page.
 * Dismissing hides that notice in this browser; incidents can't be.
 */
export function NoticeBanner({ className }: { className?: string }) {
  const status = usePublicStatus()
  const [dismissed, setDismissed] = React.useState<string[] | null>(null)
  React.useEffect(() => setDismissed(readDismissed()), [])

  const notices = (status.data?.notices ?? []).filter(
    (n) => !n.dismissible || (dismissed && !dismissed.includes(n.id))
  )
  if (!notices.length) return null

  const dismiss = (id: string) => {
    // Keep only ids still live so the list doesn't grow forever.
    const live = new Set(status.data?.notices.map((n) => n.id))
    const next = [...readDismissed().filter((x) => live.has(x)), id]
    localStorage.setItem(DISMISSED_KEY, JSON.stringify(next))
    setDismissed(next)
  }

  return (
    <div className={className}>
      {notices.map((n) => (
        <NoticeRow key={n.id} notice={n} onDismiss={() => dismiss(n.id)} />
      ))}
    </div>
  )
}

function NoticeRow({
  notice: n,
  onDismiss,
}: {
  notice: PublicNotice
  onDismiss: () => void
}) {
  const style = STYLES[n.kind]
  const when =
    n.kind === "maintenance" ? formatWindow(n.startsAt, n.endsAt) : null
  return (
    <div
      role={n.kind === "incident" ? "alert" : "status"}
      data-notice={n.kind}
      className={cn(
        "flex items-start gap-3 px-4 py-2 text-sm",
        style.className
      )}
    >
      <HugeiconsIcon icon={style.icon} className="mt-0.5 size-4 shrink-0" />
      <p className="min-w-0 flex-1">
        <strong className="font-medium">{n.title}</strong>
        {when ? <span className="opacity-90"> · {when}</span> : null}
        {n.body ? <span className="opacity-90"> {n.body}</span> : null}
        {n.linkUrl ? (
          <>
            {" "}
            <a
              href={n.linkUrl}
              target="_blank"
              rel="noreferrer"
              className="font-medium underline underline-offset-2"
            >
              Details
            </a>
          </>
        ) : null}
      </p>
      {n.dismissible ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={`Dismiss “${n.title}”`}
          className="-m-1 shrink-0 rounded p-1 opacity-80 hover:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <HugeiconsIcon icon={Cancel01Icon} className="size-4" />
        </button>
      ) : null}
    </div>
  )
}
