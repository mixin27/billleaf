"use client"

import { usePathname } from "next/navigation"

import { activeHref } from "@/config/nav"
import {
  isSettingsPath,
  type SettingsGroup,
  type SettingsItem,
  settingsNav,
} from "@/config/settings-nav"
import { useWorkspaceStore } from "@/features/workspace"

import { usePermissions } from "../permissions/can"

export type ResolvedSettingsItem = SettingsItem & {
  url: string
  active: boolean
}
export type ResolvedSettingsGroup = Omit<SettingsGroup, "items"> & {
  items: ResolvedSettingsItem[]
  active: boolean
}

/** Settings nav filtered by permission, with URLs and the current page. */
export function useSettingsNav() {
  const slug = useWorkspaceStore((s) => s.workspace?.slug)
  const pathname = usePathname()
  const { can } = usePermissions()
  const base = `/${slug ?? ""}`
  const allowed = (i: SettingsItem) => !i.permission || can(i.permission)
  const active = activeHref(
    pathname,
    base,
    settingsNav.flatMap((g) => g.items.filter(allowed).map((i) => i.href))
  )
  const groups: ResolvedSettingsGroup[] = settingsNav
    .map((g) => {
      const items = g.items.filter(allowed).map((i) => ({
        ...i,
        url: `${base}${i.href}`,
        active: i.href === active,
      }))
      return { ...g, items, active: items.some((i) => i.active) }
    })
    .filter((g) => g.items.length > 0)
  const current = groups.flatMap((g) => g.items).find((i) => i.active) ?? null
  return {
    base,
    groups,
    current,
    /** On the current item's own page, not a page under it. */
    exact: current ? pathname === current.url : false,
    inSettings: Boolean(slug) && isSettingsPath(pathname, base),
  }
}
