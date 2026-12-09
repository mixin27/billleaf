"use client"

import { PageHeader } from "@/components/page-header"

import { useSettingsNav } from "./use-settings-nav"

/**
 * The title of a settings page, from the settings nav. Pages under one
 * (a webhook, paying for a plan) draw their own.
 */
export function SettingsHeader() {
  const { current, exact } = useSettingsNav()
  if (!current || !exact || current.ownHeader) return null
  return <PageHeader title={current.title} description={current.description} />
}
