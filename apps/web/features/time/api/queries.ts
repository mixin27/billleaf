"use client"

import { keepPreviousData, useQuery } from "@tanstack/react-query"
import type {
  InvoiceFromTimeInput,
  ListTimeEntriesQuery,
} from "@workspace/contracts"

import { useWorkspaceStore } from "@/features/workspace"
import { api, unwrap } from "@/lib/api"

import { useLiveStatus } from "../live-status"

export const timeKeys = {
  all: (ws: string | undefined) => ["time", ws] as const,
  running: (ws: string | undefined) => ["time", ws, "running"] as const,
  list: (ws: string | undefined, q: ListTimeEntriesQuery) =>
    ["time", ws, "list", q] as const,
  summary: (ws: string | undefined, projectId: string) =>
    ["time", ws, "summary", projectId] as const,
  suggestions: (ws: string | undefined, q: string) =>
    ["time", ws, "suggestions", q] as const,
  tags: (ws: string | undefined) => ["time", ws, "tags"] as const,
  budgets: (ws: string | undefined) => ["time", ws, "budgets"] as const,
}

/** Workspace tags, alphabetical. */
export function useTags(enabled = true) {
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  return useQuery({
    queryKey: timeKeys.tags(ws),
    queryFn: async () => (await unwrap(api.GET("/v1/tags"))).items,
    enabled: Boolean(ws) && enabled,
    staleTime: 60_000,
  })
}

/** Recent description + project combos for the timer bar's autocomplete. */
export function useTimeSuggestions(q: string, enabled = true) {
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  return useQuery({
    queryKey: timeKeys.suggestions(ws, q),
    queryFn: async () =>
      (
        await unwrap(
          api.GET("/v1/time-entries/suggestions", {
            params: { query: q ? { q } : {} },
          })
        )
      ).items,
    enabled: Boolean(ws) && enabled,
    placeholderData: (prev) => prev,
    staleTime: 30_000,
  })
}

export function useRunningTimer(enabled = true) {
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  // Live updates keep it current (TimerLiveSync); poll only without them.
  const live = useLiveStatus((s) => s.live)
  return useQuery({
    queryKey: timeKeys.running(ws),
    queryFn: async () =>
      (await unwrap(api.GET("/v1/time-entries/running"))).entry,
    enabled: Boolean(ws) && enabled,
    refetchOnWindowFocus: true,
    refetchInterval: live ? false : 60_000,
  })
}

export function useTimeEntries(q: ListTimeEntriesQuery, enabled = true) {
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  return useQuery({
    queryKey: timeKeys.list(ws, q),
    queryFn: () =>
      unwrap(api.GET("/v1/time-entries", { params: { query: q } })),
    enabled: Boolean(ws) && enabled,
    placeholderData: (prev) => prev,
  })
}

export function useProjectTimeSummary(projectId: string, enabled = true) {
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  return useQuery({
    queryKey: timeKeys.summary(ws, projectId),
    queryFn: () =>
      unwrap(
        api.GET("/v1/projects/{id}/time-summary", {
          params: { path: { id: projectId } },
        })
      ),
    enabled: Boolean(ws) && enabled,
  })
}

/** Settings → Rates: default and member rates (needs rate.read). */
export function useRates(enabled = true) {
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  return useQuery({
    queryKey: ["rates", ws] as const,
    queryFn: () => unwrap(api.GET("/v1/rates")),
    enabled: Boolean(ws) && enabled,
  })
}

/** Active projects with an estimate, the most used first. */
export function useProjectBudgets(enabled = true) {
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  return useQuery({
    queryKey: timeKeys.budgets(ws),
    queryFn: () => unwrap(api.GET("/v1/project-budgets")),
    enabled: Boolean(ws) && enabled,
  })
}

/**
 * What invoicing this project's time would create (nothing is saved): the
 * unbilled entries in the range and the lines and totals for the picked ones.
 */
export function useInvoiceFromTimePreview(body: InvoiceFromTimeInput | null) {
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  return useQuery({
    queryKey: ["time", ws, "invoice-preview", body],
    queryFn: () =>
      unwrap(api.POST("/v1/invoices/from-time/preview", { body: body! })),
    enabled: Boolean(ws && body),
    placeholderData: keepPreviousData,
  })
}
