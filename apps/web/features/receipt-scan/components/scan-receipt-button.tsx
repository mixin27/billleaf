"use client"

import { AiScanIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  RECEIPT_SCAN_MAX_BYTES,
  type ReceiptScan,
  type ReceiptScanWarning,
} from "@workspace/contracts"
import { Button } from "@workspace/ui/components/button"
import * as React from "react"
import { toast } from "sonner"

import { BetaBadge, useFeature } from "@/components/features/feature"
import { errorMessage } from "@/lib/api"

import {
  type ScanTarget,
  useReceiptScanStatus,
  useScanReceipt,
} from "../api/queries"

const TYPES = "image/png,image/jpeg,application/pdf"

/**
 * "Scan receipt": pick a photo or PDF, the server saves it and reads it
 * with AI (ADR-0028), and `onScanned` fills the form for review. Renders
 * nothing unless the receiptScanning flag is on (ADR-0030).
 */
export function ScanReceiptButton({
  target,
  onScanned,
  disabled,
}: {
  target: ScanTarget
  onScanned: (scan: ReceiptScan) => void
  disabled?: boolean
}) {
  const status = useReceiptScanStatus()
  const scan = useScanReceipt()
  const feature = useFeature("receiptScanning")
  const input = React.useRef<HTMLInputElement>(null)
  if (!feature.on || !status.data?.enabled) return null
  const left = status.data.scansLeft
  const none = left === 0

  const pick = (file: File | undefined) => {
    if (input.current) input.current.value = ""
    if (!file) return
    if (file.size > RECEIPT_SCAN_MAX_BYTES) {
      toast.error("That file is larger than 5 MB")
      return
    }
    scan.mutate(
      { target, file },
      {
        onSuccess: (result) => onScanned(result),
        onError: (err) => toast.error(errorMessage(err)),
      }
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed p-3">
      <input
        ref={input}
        type="file"
        accept={TYPES}
        className="sr-only"
        aria-label="Receipt to scan"
        onChange={(e) => pick(e.target.files?.[0])}
      />
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={disabled || scan.isPending || none}
        onClick={() => input.current?.click()}
      >
        <HugeiconsIcon icon={AiScanIcon} strokeWidth={1.8} />
        {scan.isPending ? "Reading receipt…" : "Scan receipt"}
      </Button>
      {feature.beta ? <BetaBadge /> : null}
      <p className="min-w-0 flex-1 text-xs text-muted-foreground">
        {none
          ? "No scans left this month on your plan."
          : `Fill the form from a photo or PDF. Check the details before saving.${
              left !== null ? ` ${left} left this month.` : ""
            }`}
      </p>
    </div>
  )
}

/** The scan's notes (another currency, hard to read). */
export function ScanWarnings({ warnings }: { warnings: ReceiptScanWarning[] }) {
  if (warnings.length === 0) return null
  return (
    <ul className="grid gap-1 rounded-md bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
      {warnings.map((w) => (
        <li key={w.code}>{w.message}</li>
      ))}
    </ul>
  )
}

/** Small "from receipt" tag next to a field the scan filled. */
export function FromReceipt({ show }: { show: boolean }) {
  if (!show) return null
  return (
    <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
      from receipt
    </span>
  )
}
