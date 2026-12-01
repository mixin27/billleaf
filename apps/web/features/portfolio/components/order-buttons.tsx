"use client"

import { Button } from "@workspace/ui/components/button"
import { ArrowDown01Icon, ArrowUp01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

/** Move an item up or down a short list (keyboard and screen-reader friendly). */
export function OrderButtons({
  index,
  count,
  label,
  disabled,
  onMove,
}: {
  index: number
  count: number
  /** What's moved, read out with the button ("Move Website up"). */
  label: string
  disabled?: boolean
  onMove: (from: number, to: number) => void
}) {
  return (
    <span className="flex shrink-0 gap-0.5">
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        aria-label={`Move ${label} up`}
        disabled={disabled || index === 0}
        onClick={() => onMove(index, index - 1)}
      >
        <HugeiconsIcon icon={ArrowUp01Icon} />
      </Button>
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        aria-label={`Move ${label} down`}
        disabled={disabled || index === count - 1}
        onClick={() => onMove(index, index + 1)}
      >
        <HugeiconsIcon icon={ArrowDown01Icon} />
      </Button>
    </span>
  )
}

/** `list` with the item at `from` moved to `to`. */
export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item!)
  return next
}
