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

const rtf = () =>
  new Intl.RelativeTimeFormat(undefined, { numeric: "auto", style: "short" })

/** "5 min. ago", "yesterday"; a date after a week. */
export function ago(iso: string, now = Date.now()) {
  const s = Math.round((new Date(iso).getTime() - now) / 1000)
  const abs = Math.abs(s)
  if (abs < 60) return rtf().format(0, "second")
  if (abs < 3600) return rtf().format(Math.round(s / 60), "minute")
  if (abs < 86_400) return rtf().format(Math.round(s / 3600), "hour")
  if (abs < 7 * 86_400) return rtf().format(Math.round(s / 86_400), "day")
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
    new Date(iso)
  )
}
