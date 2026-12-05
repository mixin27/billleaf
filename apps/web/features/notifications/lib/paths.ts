import type { InboxNotification } from "@workspace/contracts"

/**
 * Where a notification opens on the web. Its `path` is the phone's
 * (`/quote/:id`, `/time?week=`); null when there's nothing to open.
 */
export function webHref(n: InboxNotification): string | null {
  const slug = n.workspace?.slug
  if (!slug) return null
  const base = `/${slug}`
  if (!n.path)
    return n.type.startsWith("portfolio.") ? `${base}/settings/portfolio` : null
  const [path, query = ""] = n.path.split("?")
  const [, kind, id] = path!.split("/")
  switch (kind) {
    case "quote":
      return id ? `${base}/quotes/${id}` : `${base}/quotes`
    case "contract":
      return id ? `${base}/contracts/${id}` : `${base}/contracts`
    case "invoice":
      return id ? `${base}/invoices/${id}` : `${base}/invoices`
    case "approval":
      return `${base}/time?tab=approvals`
    case "time": {
      const week = new URLSearchParams(query).get("week")
      return week
        ? `${base}/time?tab=timesheet&week=${encodeURIComponent(week)}`
        : `${base}/time`
    }
    default:
      return base
  }
}
