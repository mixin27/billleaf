import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { ReceiptScan } from "@workspace/contracts"
import { File } from "expo-file-system"

import { api, ApiError, apiHeaders, unwrap } from "@/lib/api"
import { API_URL } from "@/lib/config"
import type { ReceiptPhoto } from "@/lib/receipt-photo"
import { useWorkspaceStore } from "@/stores/workspace-store"

const useWs = () => useWorkspaceStore((s) => s.workspace?.id)

/** Same key as the web (`apps/web/features/receipt-scan/api/queries.ts`). */
export const receiptScanKeys = {
  status: (ws: string | undefined) => ["receipt-scan", ws, "status"] as const,
}

/** Whether "Fill from photo" is available, and scans left this month. */
export function useReceiptScanStatus(enabled = true) {
  const ws = useWs()
  return useQuery({
    queryKey: receiptScanKeys.status(ws),
    queryFn: () => unwrap(api.GET("/v1/receipt-scan")),
    enabled: Boolean(ws) && enabled,
    staleTime: 60_000,
  })
}

export type ScanTarget =
  { kind: "expense" } | { kind: "cashbook"; bookId: string }

/**
 * Send the photo to be read with AI (ADR-0028). The server saves it and
 * returns its `fileId`: pass that when saving instead of uploading the
 * photo again.
 */
export function useScanReceipt() {
  const qc = useQueryClient()
  const ws = useWs()
  return useMutation({
    mutationFn: async ({
      target,
      photo,
    }: {
      target: ScanTarget
      photo: ReceiptPhoto
    }): Promise<ReceiptScan> => {
      const form = new FormData()
      form.append("file", new File(photo.uri))
      const path =
        target.kind === "expense"
          ? "/v1/expenses/receipt-scan"
          : `/v1/cashbooks/${target.bookId}/receipt-scan`
      const res = await fetch(`${API_URL}${path}`, {
        method: "POST",
        body: form,
        headers: await apiHeaders(),
      })
      const body: unknown = await res.json().catch(() => undefined)
      if (!res.ok) throw new ApiError(res.status, body as never)
      return body as ReceiptScan
    },
    onSettled: () =>
      qc.invalidateQueries({ queryKey: receiptScanKeys.status(ws) }),
  })
}
