"use client"

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarRail,
} from "@workspace/ui/components/sidebar"
import { usePathname, useSearchParams } from "next/navigation"
import * as React from "react"

import { SidebarTimer } from "@/features/time"

import { useLastAppPage } from "./last-app-page"
import { NavItemLink, NavMain } from "./nav-main"
import { NavUser } from "./nav-user"
import { SearchButton } from "./search-button"
import { SettingsBackLink, SettingsSidebarNav } from "./settings-sidebar"
import { useNav } from "./use-nav"
import { useSettingsNav } from "./use-settings-nav"
import { WorkspaceSwitcher } from "./workspace-switcher"

/** Remembers the last page outside settings, for "Back to …". */
function TrackLastAppPage({ inSettings }: { inSettings: boolean }) {
  const pathname = usePathname()
  const search = useSearchParams()
  const set = useLastAppPage((s) => s.set)
  React.useEffect(() => {
    if (inSettings) return
    const q = search.toString()
    set(q ? `${pathname}?${q}` : pathname)
  }, [inSettings, pathname, search, set])
  return null
}

/**
 * The app's sidebar. In settings (and Your account) it shows the settings
 * pages instead, with a way back.
 */
export function AppSidebar() {
  const { groups, settings } = useNav()
  const { inSettings } = useSettingsNav()
  return (
    <Sidebar variant="inset" collapsible="icon">
      <React.Suspense fallback={null}>
        <TrackLastAppPage inSettings={inSettings} />
      </React.Suspense>
      <SidebarHeader className="gap-1">
        <WorkspaceSwitcher />
        {inSettings ? (
          <SettingsBackLink />
        ) : (
          <>
            <SearchButton />
            <SidebarTimer />
          </>
        )}
      </SidebarHeader>
      <SidebarContent>
        {inSettings ? <SettingsSidebarNav /> : <NavMain groups={groups} />}
      </SidebarContent>
      <SidebarFooter>
        {settings && !inSettings ? (
          <SidebarMenu>
            <NavItemLink item={settings} />
          </SidebarMenu>
        ) : null}
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
