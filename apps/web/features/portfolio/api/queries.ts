"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type {
  CreatePortfolioServiceInput,
  CreatePortfolioWorkInput,
  Portfolio,
  UpdatePortfolioInput,
  UpdatePortfolioServiceInput,
  UpdatePortfolioWorkInput,
} from "@workspace/contracts"

import { useWorkspaceStore } from "@/features/workspace"
import { api, unwrap } from "@/lib/api"

export const portfolioKeys = {
  all: (ws: string | undefined) => ["portfolio", ws] as const,
  page: (ws: string | undefined) => ["portfolio", ws, "page"] as const,
  handle: (ws: string | undefined, handle: string) =>
    ["portfolio", ws, "handle", handle] as const,
}

export function usePortfolio(enabled = true) {
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  return useQuery({
    queryKey: portfolioKeys.page(ws),
    queryFn: () => unwrap(api.GET("/v1/portfolio")) as Promise<Portfolio>,
    enabled: Boolean(ws) && enabled,
  })
}

/** Whether `handle` is free; skipped while it's the page's own. */
export function useHandleCheck(handle: string, enabled: boolean) {
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  return useQuery({
    queryKey: portfolioKeys.handle(ws, handle),
    queryFn: () =>
      unwrap(
        api.GET("/v1/portfolio/handle-check", {
          params: { query: { handle } },
        })
      ),
    enabled: Boolean(ws) && enabled,
    staleTime: 30_000,
  })
}

function useInvalidate() {
  const qc = useQueryClient()
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  return () => qc.invalidateQueries({ queryKey: portfolioKeys.all(ws) })
}

export function useUpdatePortfolio() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: (body: UpdatePortfolioInput) =>
      unwrap(api.PUT("/v1/portfolio", { body: body as never })),
    onSuccess: invalidate,
  })
}

export function usePublishPortfolio() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: (published: boolean) =>
      unwrap(api.POST("/v1/portfolio/publish", { body: { published } })),
    onSuccess: invalidate,
  })
}

export function useRefreshPortfolio() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: () => unwrap(api.POST("/v1/portfolio/refresh")),
    onSuccess: invalidate,
  })
}

export function useSaveService() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: ({
      id,
      ...body
    }: (CreatePortfolioServiceInput | UpdatePortfolioServiceInput) & {
      id?: string
    }) =>
      id
        ? unwrap(
            api.PATCH("/v1/portfolio/services/{id}", {
              params: { path: { id } },
              body: body as never,
            })
          )
        : unwrap(api.POST("/v1/portfolio/services", { body: body as never })),
    onSuccess: invalidate,
  })
}

export function useDeleteService() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(
        api.DELETE("/v1/portfolio/services/{id}", { params: { path: { id } } })
      ),
    onSuccess: invalidate,
  })
}

export function useSaveWork() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: ({
      id,
      ...body
    }: (CreatePortfolioWorkInput | UpdatePortfolioWorkInput) & {
      id?: string
    }) =>
      id
        ? unwrap(
            api.PATCH("/v1/portfolio/work/{id}", {
              params: { path: { id } },
              body: body as never,
            })
          )
        : unwrap(api.POST("/v1/portfolio/work", { body: body as never })),
    onSuccess: invalidate,
  })
}

export function useDeleteWork() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(
        api.DELETE("/v1/portfolio/work/{id}", { params: { path: { id } } })
      ),
    onSuccess: invalidate,
  })
}

/**
 * Saves a new order for services or work: each item gets its index as its
 * position (lists are short).
 */
export function useReorder(kind: "services" | "work") {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (ids: string[]) => {
      for (const [position, id] of ids.entries())
        if (kind === "services")
          await unwrap(
            api.PATCH("/v1/portfolio/services/{id}", {
              params: { path: { id } },
              body: { position } as never,
            })
          )
        else
          await unwrap(
            api.PATCH("/v1/portfolio/work/{id}", {
              params: { path: { id } },
              body: { position } as never,
            })
          )
    },
    onSettled: invalidate,
  })
}

// ── Testimonials and inquiries (ADR-0022) ─────────────────────────────────

export function useTestimonials(enabled = true) {
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  return useQuery({
    queryKey: [...portfolioKeys.all(ws), "testimonials"],
    queryFn: () => unwrap(api.GET("/v1/portfolio/testimonials")),
    enabled: Boolean(ws) && enabled,
  })
}

export function useReviewTestimonial() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: ({
      id,
      action,
    }: {
      id: string
      action: "approve" | "hide" | "delete"
    }) =>
      action === "delete"
        ? unwrap(
            api.DELETE("/v1/portfolio/testimonials/{id}", {
              params: { path: { id } },
            })
          )
        : action === "approve"
          ? unwrap(
              api.POST("/v1/portfolio/testimonials/{id}/approve", {
                params: { path: { id } },
              })
            )
          : unwrap(
              api.POST("/v1/portfolio/testimonials/{id}/hide", {
                params: { path: { id } },
              })
            ),
    onSettled: invalidate,
  })
}

export function useInquiries(
  status: "new" | "converted" | "archived" | undefined,
  enabled = true
) {
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  return useQuery({
    queryKey: [...portfolioKeys.all(ws), "inquiries", status ?? "all"],
    queryFn: () =>
      unwrap(
        api.GET("/v1/portfolio/inquiries", {
          params: { query: status ? { status } : {} },
        })
      ),
    enabled: Boolean(ws) && enabled,
  })
}

export function useInquiryAction() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: ({
      id,
      action,
    }: {
      id: string
      action: "convert" | "archive"
    }) =>
      action === "convert"
        ? unwrap(
            api.POST("/v1/portfolio/inquiries/{id}/convert", {
              params: { path: { id } },
            })
          )
        : unwrap(
            api.POST("/v1/portfolio/inquiries/{id}/archive", {
              params: { path: { id } },
            })
          ),
    onSettled: invalidate,
  })
}

/** Page views and Hire me counts per day (ADR-0023). */
export function usePortfolioAnalytics(days = 30) {
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  return useQuery({
    queryKey: [...portfolioKeys.all(ws), "analytics", days],
    queryFn: () =>
      unwrap(
        api.GET("/v1/portfolio/analytics", { params: { query: { days } } })
      ),
    enabled: Boolean(ws),
    staleTime: 60_000,
  })
}
