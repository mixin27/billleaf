"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { ReceiptScan } from "@workspace/contracts"

import { useWorkspaceStore } from "@/features/workspace"
import { api, ApiError, unwrap } from "@/lib/api"
import { env } from "@/lib/env"

export const receiptScanKeys = {
  status: (ws: string | undefined) => ["receipt-scan", ws, "status"] as const,
}

/** Whether "Scan receipt" is available, and scans left this month. */
export function useReceiptScanStatus(enabled = true) {
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  return useQuery({
    queryKey: receiptScanKeys.status(ws),
    queryFn: () => unwrap(api.GET("/v1/receipt-scan")),
    enabled: Boolean(ws) && enabled,
    staleTime: 60_000,
  })
}

/** Where the scan is for: an expense, or an entry in a cashbook. */
export type ScanTarget =
  { kind: "expense" } | { kind: "cashbook"; bookId: string }

export function useScanReceipt() {
  const qc = useQueryClient()
  const ws = useWorkspaceStore((s) => s.workspace?.id)
  return useMutation({
    mutationFn: async ({
      target,
      file,
    }: {
      target: ScanTarget
      file: File
    }): Promise<ReceiptScan> => {
      const form = new FormData()
      form.append("file", file)
      const path =
        target.kind === "expense"
          ? "/v1/expenses/receipt-scan"
          : `/v1/cashbooks/${target.bookId}/receipt-scan`
      const res = await fetch(`${env.NEXT_PUBLIC_API_URL}${path}`, {
        method: "POST",
        body: form,
        credentials: "include",
        headers: ws ? { "x-workspace-id": ws } : {},
      })
      const body = await res.json().catch(() => undefined)
      if (!res.ok) throw new ApiError(res.status, body)
      return body as ReceiptScan
    },
    onSettled: () =>
      qc.invalidateQueries({ queryKey: receiptScanKeys.status(ws) }),
  })
}
