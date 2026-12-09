"use client"

import { ArrowDown01Icon, ArrowLeft01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@workspace/ui/components/collapsible"
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@workspace/ui/components/sidebar"
import Link from "next/link"
import * as React from "react"

import { usePermissions } from "@/components/permissions/can"
import { usePortfolio } from "@/features/portfolio"
import { useWorkspaceStore } from "@/features/workspace"

import { useLastAppPage } from "./last-app-page"
import { type ResolvedSettingsGroup, useSettingsNav } from "./use-settings-nav"

const CLOSED_KEY = "billleaf.settings-nav.closed"

/** Groups you closed, remembered in this browser. */
function useClosedGroups() {
  const [closed, setClosed] = React.useState<string[]>([])
  React.useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(CLOSED_KEY) ?? "[]")
      if (Array.isArray(v)) setClosed(v.filter((x) => typeof x === "string"))
    } catch {
      // Unreadable: start with every group open.
    }
  }, [])
  const toggle = (id: string, open: boolean) =>
    setClosed((c) => {
      const next = open ? c.filter((x) => x !== id) : [...new Set([...c, id])]
      localStorage.setItem(CLOSED_KEY, JSON.stringify(next))
      return next
    })
  return [closed, toggle] as const
}

/** "← Back to Acme": to the last page you were on, or Home. */
export function SettingsBackLink() {
  const { isMobile, setOpenMobile } = useSidebar()
  const ws = useWorkspaceStore((s) => s.workspace)
  const last = useLastAppPage((s) => s.url)
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          tooltip={`Back to ${ws?.name ?? "the app"}`}
          render={
            <Link
              href={
                // Only a page in this workspace (not one you switched from).
                last && ws && last.startsWith(`/${ws.slug}`)
                  ? last
                  : `/${ws?.slug ?? ""}`
              }
              onClick={() => isMobile && setOpenMobile(false)}
            />
          }
        >
          <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={1.8} />
          <span className="truncate">Back to {ws?.name ?? "the app"}</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

/**
 * The settings sidebar: groups that open and close, each with its pages.
 * Collapsed to icons, a group's icon opens its first page.
 */
export function SettingsSidebarNav() {
  const { groups } = useSettingsNav()
  const [closed, toggle] = useClosedGroups()
  const { can } = usePermissions()
  // Testimonials to review and Hire me requests.
  const portfolio = usePortfolio(can("portfolio.manage"))
  const waiting = portfolio.data
    ? portfolio.data.pending.testimonials + portfolio.data.pending.inquiries
    : 0
  return (
    <SidebarGroup>
      <SidebarGroupLabel>Settings</SidebarGroupLabel>
      <SidebarMenu>
        {groups.map((g) => (
          <SettingsGroupItem
            key={g.id}
            group={g}
            // The current page's group is always open.
            open={g.active || !closed.includes(g.id)}
            onOpenChange={(o) => toggle(g.id, o)}
            badge={(href) =>
              href === "/settings/portfolio" && waiting ? waiting : null
            }
          />
        ))}
      </SidebarMenu>
    </SidebarGroup>
  )
}

function SettingsGroupItem({
  group: g,
  open,
  onOpenChange,
  badge,
}: {
  group: ResolvedSettingsGroup
  open: boolean
  onOpenChange: (open: boolean) => void
  badge: (href: string) => number | null
}) {
  const { isMobile, setOpenMobile, state } = useSidebar()
  const close = () => isMobile && setOpenMobile(false)
  const icon = <HugeiconsIcon icon={g.icon} strokeWidth={1.8} />

  // A group of one page is just a link to it. Collapsed to icons, there's
  // no room for the pages, so a group's icon opens its first one.
  const single = g.items.length === 1 ? g.items[0]! : null
  if (single || (state === "collapsed" && !isMobile)) {
    const to = single ?? g.items[0]!
    const n = single ? badge(single.href) : null
    return (
      <SidebarMenuItem>
        <SidebarMenuButton
          isActive={g.active}
          aria-current={single?.active ? "page" : undefined}
          tooltip={single?.title ?? g.label}
          render={<Link href={to.url} onClick={close} />}
        >
          {icon}
          <span>{single?.title ?? g.label}</span>
        </SidebarMenuButton>
        {n ? (
          <SidebarMenuBadge
            className="rounded-full bg-emerald-600 text-[11px] text-white peer-hover/menu-button:text-white peer-data-active/menu-button:text-white"
            aria-label={`${n} waiting`}
          >
            {n}
          </SidebarMenuBadge>
        ) : null}
      </SidebarMenuItem>
    )
  }

  return (
    <Collapsible
      open={open}
      onOpenChange={onOpenChange}
      render={<SidebarMenuItem />}
    >
      <CollapsibleTrigger
        render={
          <SidebarMenuButton tooltip={g.label} className="group/trigger" />
        }
      >
        {icon}
        <span>{g.label}</span>
        <HugeiconsIcon
          icon={ArrowDown01Icon}
          strokeWidth={1.8}
          className="ml-auto transition-transform group-data-[panel-open]/trigger:rotate-180"
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <SidebarMenuSub>
          {g.items.map((i) => {
            const n = badge(i.href)
            return (
              <SidebarMenuSubItem key={i.href}>
                <SidebarMenuSubButton
                  isActive={i.active}
                  aria-current={i.active ? "page" : undefined}
                  render={<Link href={i.url} onClick={close} />}
                >
                  <span>{i.title}</span>
                  {n ? (
                    <span
                      className="ml-auto rounded-full bg-emerald-600 px-1.5 py-px text-[11px] font-medium text-white"
                      aria-label={`${n} waiting`}
                    >
                      {n}
                    </span>
                  ) : null}
                </SidebarMenuSubButton>
              </SidebarMenuSubItem>
            )
          })}
        </SidebarMenuSub>
      </CollapsibleContent>
    </Collapsible>
  )
}
