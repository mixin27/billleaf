import type { InboxNotification } from "@workspace/contracts"

/** The screens a notification's path may open in this version of the app. */
const SCREENS =
  /^\/(quote|contract|invoice|approval)\/[\w-]+$|^\/time(\?week=\d{4}-\d{2}-\d{2})?$|^\/(notifications)?$/

/**
 * Where tapping an inbox item goes: its path, when this app has that
 * screen; null for nothing to open (or a path from a newer server).
 */
export function inboxPath(n: Pick<InboxNotification, "path">): string | null {
  return n.path && SCREENS.test(n.path) ? n.path : null
}

/**
 * "just now", "5 min ago", "2 hr ago", "yesterday", "3 days ago"; a date
 * after a week. Plain English, not Intl's RelativeTimeFormat: Hermes (the
 * app's JavaScript engine) doesn't have it, and calling it crashed the
 * notifications screen.
 */
export function ago(iso: string, now = Date.now()) {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000))
  if (s < 60) return "just now"
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86_400) return `${Math.floor(s / 3600)} hr ago`
  const days = Math.floor(s / 86_400)
  if (days === 1) return "yesterday"
  if (days < 7) return `${days} days ago`
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
    new Date(iso)
  )
}
