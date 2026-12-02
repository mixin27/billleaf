"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { api, ApiError, unwrap } from "@/lib/api"
import { openPdf } from "@/lib/download"
import { env } from "@/lib/env"

/**
 * Client-portal data. Requests carry the `billleaf_portal` cookie (the
 * typed client sends credentials); a 401 means "show the sign-in form".
 */
export const portalKeys = {
  all: (slug: string) => ["portal", slug] as const,
  workspace: (slug: string) => ["portal", slug, "workspace"] as const,
  me: (slug: string) => ["portal", slug, "me"] as const,
  list: (slug: string, kind: string) => ["portal", slug, "list", kind] as const,
  doc: (slug: string, kind: string, id: string) =>
    ["portal", slug, "doc", kind, id] as const,
}

const path = { params: (slug: string) => ({ path: { slug } }) }

export function usePortalWorkspace(slug: string) {
  return useQuery({
    queryKey: portalKeys.workspace(slug),
    queryFn: () =>
      unwrap(api.GET("/v1/portal/{slug}", { params: path.params(slug) })),
    staleTime: 5 * 60_000,
  })
}

export function usePortalMe(slug: string) {
  return useQuery({
    queryKey: portalKeys.me(slug),
    queryFn: () =>
      unwrap(api.GET("/v1/portal/{slug}/me", { params: path.params(slug) })),
    retry: false,
  })
}

export const isSignedOut = (e: unknown) =>
  e instanceof ApiError && e.status === 401

export function usePortalQuotes(slug: string) {
  return useQuery({
    queryKey: portalKeys.list(slug, "quotes"),
    queryFn: async () =>
      (
        await unwrap(
          api.GET("/v1/portal/{slug}/quotes", { params: path.params(slug) })
        )
      ).items,
  })
}

export function usePortalInvoices(slug: string) {
  return useQuery({
    queryKey: portalKeys.list(slug, "invoices"),
    queryFn: async () =>
      (
        await unwrap(
          api.GET("/v1/portal/{slug}/invoices", { params: path.params(slug) })
        )
      ).items,
  })
}

export function usePortalContracts(slug: string) {
  return useQuery({
    queryKey: portalKeys.list(slug, "contracts"),
    queryFn: async () =>
      (
        await unwrap(
          api.GET("/v1/portal/{slug}/contracts", { params: path.params(slug) })
        )
      ).items,
  })
}

export function usePortalReceipts(slug: string) {
  return useQuery({
    queryKey: portalKeys.list(slug, "receipts"),
    queryFn: async () =>
      (
        await unwrap(
          api.GET("/v1/portal/{slug}/receipts", { params: path.params(slug) })
        )
      ).items,
  })
}

export function usePortalQuote(slug: string, id: string) {
  return useQuery({
    queryKey: portalKeys.doc(slug, "quote", id),
    queryFn: () =>
      unwrap(
        api.GET("/v1/portal/{slug}/quotes/{id}", {
          params: { path: { slug, id } },
        })
      ),
  })
}

export function usePortalInvoice(slug: string, id: string) {
  return useQuery({
    queryKey: portalKeys.doc(slug, "invoice", id),
    queryFn: () =>
      unwrap(
        api.GET("/v1/portal/{slug}/invoices/{id}", {
          params: { path: { slug, id } },
        })
      ),
  })
}

export function usePortalContract(slug: string, id: string) {
  return useQuery({
    queryKey: portalKeys.doc(slug, "contract", id),
    queryFn: () =>
      unwrap(
        api.GET("/v1/portal/{slug}/contracts/{id}", {
          params: { path: { slug, id } },
        })
      ),
  })
}

/**
 * Open a document's PDF in a new tab. Fetched with the portal cookie and
 * shown from a blob, so the client never lands on the API domain (Chrome
 * flags token-carrying links that bounce between our domains).
 */
export function openPortalPdf(
  slug: string,
  kind: "quotes" | "invoices" | "contracts" | "receipts",
  id: string
) {
  return openPdf(`/v1/portal/${encodeURIComponent(slug)}/${kind}/${id}/pdf`)
}

export function useRequestSignIn(slug: string) {
  return useMutation({
    mutationFn: (email: string) =>
      unwrap(
        api.POST("/v1/portal/{slug}/sign-in", {
          params: path.params(slug),
          body: { email },
        })
      ),
  })
}

export function useCreatePortalSession() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (token: string) =>
      unwrap(api.POST("/v1/portal/session", { body: { token } })),
    onSuccess: (s) =>
      qc.invalidateQueries({ queryKey: portalKeys.all(s.workspaceSlug) }),
  })
}

export function usePortalSignOut(slug: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => unwrap(api.POST("/v1/portal/sign-out")),
    onSuccess: () => qc.removeQueries({ queryKey: portalKeys.all(slug) }),
  })
}

function useRespond<TBody>(
  slug: string,
  run: (body: TBody) => Promise<unknown>
) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: run,
    onSuccess: () => qc.invalidateQueries({ queryKey: portalKeys.all(slug) }),
  })
}

export function useAcceptQuote(slug: string, id: string) {
  return useRespond(slug, (name: string) =>
    unwrap(
      api.POST("/v1/portal/{slug}/quotes/{id}/accept", {
        params: { path: { slug, id } },
        body: { name },
      })
    )
  )
}

export function useDeclineQuote(slug: string, id: string) {
  return useRespond(slug, (reason: string) =>
    unwrap(
      api.POST("/v1/portal/{slug}/quotes/{id}/decline", {
        params: { path: { slug, id } },
        body: { reason } as never,
      })
    )
  )
}

export function useSignContract(slug: string, id: string) {
  return useRespond(slug, (name: string) =>
    unwrap(
      api.POST("/v1/portal/{slug}/contracts/{id}/sign", {
        params: { path: { slug, id } },
        body: { name, agree: true },
      })
    )
  )
}

export function useDeclineContract(slug: string, id: string) {
  return useRespond(slug, (reason: string) =>
    unwrap(
      api.POST("/v1/portal/{slug}/contracts/{id}/decline", {
        params: { path: { slug, id } },
        body: { reason } as never,
      })
    )
  )
}

/** "I've paid": screenshot + details (multipart; the portal cookie scopes it). */
export function useSubmitPaymentProof(slug: string, invoiceId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: {
      file: File
      amount: number
      paidOn: string
      paymentAccountId?: string
      reference?: string
      note?: string
    }) => {
      const form = new FormData()
      form.append("amount", String(v.amount))
      form.append("paidOn", v.paidOn)
      if (v.paymentAccountId)
        form.append("paymentAccountId", v.paymentAccountId)
      if (v.reference) form.append("reference", v.reference)
      if (v.note) form.append("note", v.note)
      form.append("file", v.file)
      const res = await fetch(
        `${env.NEXT_PUBLIC_API_URL}/v1/portal/${encodeURIComponent(slug)}/invoices/${invoiceId}/payment-proofs`,
        { method: "POST", body: form, credentials: "include" }
      )
      const body = await res.json().catch(() => undefined)
      if (!res.ok) throw new ApiError(res.status, body)
      return body
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: portalKeys.all(slug) }),
  })
}

/** The client's testimonial for the business's public page (ADR-0022). */
export function usePortalTestimonial(slug: string) {
  return useQuery({
    queryKey: [...portalKeys.all(slug), "testimonial"],
    queryFn: () =>
      unwrap(
        api.GET("/v1/portal/{slug}/testimonial", { params: path.params(slug) })
      ),
    retry: false,
  })
}

export function useSavePortalTestimonial(slug: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: {
      body: string
      authorName: string
      authorRole: string | null
      consent: true
    }) =>
      unwrap(
        api.PUT("/v1/portal/{slug}/testimonial", {
          params: path.params(slug),
          body,
        })
      ),
    onSuccess: (data) =>
      qc.setQueryData([...portalKeys.all(slug), "testimonial"], data),
  })
}

export function useRemovePortalTestimonial(slug: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () =>
      unwrap(
        api.POST("/v1/portal/{slug}/testimonial/remove", {
          params: path.params(slug),
        })
      ),
    onSuccess: (data) =>
      qc.setQueryData([...portalKeys.all(slug), "testimonial"], data),
  })
}

/** The client's time for a month (YYYY-MM), when the portal shows it. */
export function usePortalTime(slug: string, month: string, page: number) {
  return useQuery({
    queryKey: [...portalKeys.list(slug, "time"), month, page],
    queryFn: () =>
      unwrap(
        api.GET("/v1/portal/{slug}/time", {
          params: { path: { slug }, query: { month, page } },
        })
      ),
    placeholderData: (prev) => prev,
  })
}
