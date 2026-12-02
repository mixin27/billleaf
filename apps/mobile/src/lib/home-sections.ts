import type { IconName } from "@/components/ui"

import { canTrackTime, moneyPanes, type NavMe } from "./nav"

export type HomeSectionKey =
  | "wallet"
  | "quickActions"
  | "attention"
  | "time"
  | "owed"
  | "received"
  | "books"

export type HomeSection = {
  key: HomeSectionKey
  label: string
  /** What it shows, under the name in the editor. */
  hint: string
  icon: IconName
}

/** Every section, in the default order. */
export const HOME_SECTIONS: HomeSection[] = [
  {
    key: "wallet",
    label: "Cash on hand",
    hint: "Your books' balance, or your week if you don't use books",
    icon: "wallet",
  },
  {
    key: "quickActions",
    label: "Quick actions",
    hint: "One-tap shortcuts",
    icon: "grid",
  },
  {
    key: "attention",
    label: "Needs attention",
    hint: "Overdue invoices, a timer left running, timesheets to review",
    icon: "alert",
  },
  {
    key: "time",
    label: "Your time",
    hint: "Hours tracked this week, month or year",
    icon: "clock",
  },
  {
    key: "owed",
    label: "Owed to you",
    hint: "Unpaid invoices",
    icon: "invoice",
  },
  {
    key: "received",
    label: "Received",
    hint: "Payments this month",
    icon: "payment",
  },
  { key: "books", label: "Your books", hint: "Recent books", icon: "book" },
]

const KEYS = HOME_SECTIONS.map((s) => s.key)

export type SavedSection = { key: HomeSectionKey; visible: boolean }

/** Whether your role and plan let a section show anything. */
export function canShow(key: HomeSectionKey, me: NavMe | undefined): boolean {
  const has = (p: string) => me?.permissions.includes(p) ?? false
  const cashbook = moneyPanes(me?.permissions).includes("cashbook")
  switch (key) {
    case "wallet":
      return cashbook || canTrackTime(me)
    case "quickActions":
    case "attention":
      return true
    case "time":
      return canTrackTime(me)
    case "owed":
      return has("invoice.read")
    case "received":
      return has("payment.read")
    case "books":
      return cashbook
  }
}

/**
 * Home's sections in order with whether each shows: your own layout (kept
 * on the phone; null = the default), without sections your role can't
 * use. A section added in a later version joins, shown, after the one it
 * follows by default.
 */
export function homeSections(
  me: NavMe | undefined,
  saved: readonly SavedSection[] | null
): SavedSection[] {
  const seen = new Set<HomeSectionKey>()
  const out: SavedSection[] = []
  for (const s of saved ?? []) {
    if (!KEYS.includes(s.key) || seen.has(s.key)) continue
    seen.add(s.key)
    out.push({ key: s.key, visible: s.visible })
  }
  KEYS.forEach((key, i) => {
    if (seen.has(key)) return
    const before = KEYS.slice(0, i).reverse()
    const at = before.reduce(
      (found, k) => (found >= 0 ? found : out.findIndex((s) => s.key === k)),
      -1
    )
    out.splice(at + 1, 0, { key, visible: true })
    seen.add(key)
  })
  return out.filter((s) => canShow(s.key, me))
}

/** Moves the item at `from` to `to` (both clamped), as a new array. */
export function moveItem<T>(list: readonly T[], from: number, to: number) {
  const next = [...list]
  const [item] = next.splice(from, 1)
  if (item === undefined) return next
  next.splice(Math.max(0, Math.min(to, next.length)), 0, item)
  return next
}
