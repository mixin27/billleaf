import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query"
import type { Cashbook } from "@workspace/contracts"

import { api, unwrap } from "@/lib/api"
import { MAX_WALLET_BOOKS } from "@/lib/home-wallet"
import { useWorkspaceStore } from "@/stores/workspace-store"

/** GET /v1/dashboard (sections are null without permission), same key as web. */
export function useDashboard() {
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  return useQuery({
    queryKey: ["dashboard", ws],
    queryFn: () => unwrap(api.GET("/v1/dashboard")),
    enabled: Boolean(ws),
    staleTime: 60_000,
  })
}

/**
 * Your own time for a range (GET /v1/time/reports/summary, memberId=me):
 * totals, seconds per day and the top projects. Owners see only their
 * own time here too.
 */
export function useMyTimeSummary(
  range: { from: string; to: string } | undefined,
  enabled = true
) {
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  return useQuery({
    queryKey: ["time", ws, "summary", "me", range],
    enabled: Boolean(ws && range) && enabled,
    placeholderData: (prev) => prev,
    queryFn: () =>
      unwrap(
        api.GET("/v1/time/reports/summary", {
          params: {
            query: {
              from: range!.from,
              to: range!.to,
              memberId: "me",
              groupBy: "project",
            },
          },
        })
      ),
  })
}

/**
 * Each book's cash in, cash out and closing balance for a range (one
 * report per book, at most MAX_WALLET_BOOKS), by book id.
 */
export function useBooksPeriod(
  books: Cashbook[],
  range: { from: string; to: string } | undefined
) {
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  const list = books.slice(0, MAX_WALLET_BOOKS)
  const results = useQueries({
    queries: list.map((b) => ({
      queryKey: ["cashbooks", ws, "book", b.id, "report", range],
      enabled: Boolean(ws && range),
      placeholderData: keepPreviousData,
      queryFn: () =>
        unwrap(
          api.GET("/v1/cashbooks/{bookId}/report", {
            params: { path: { bookId: b.id }, query: range },
          })
        ),
    })),
  })
  const byBook = new Map<
    string,
    { totalIn: number; totalOut: number; closingBalance: number }
  >()
  results.forEach((r, i) => {
    if (r.data) byBook.set(list[i]!.id, r.data)
  })
  return { byBook, capped: books.length > list.length }
}
