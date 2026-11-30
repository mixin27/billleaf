import { create } from "zustand"

/**
 * When the app last got a successful answer from Billleaf (any API call,
 * or a queued offline change sent). Shown as "Last synced" on Account and
 * Offline changes.
 */
const lastSynced = create<{ at: number | null }>(() => ({ at: null }))

export function markSynced() {
  lastSynced.setState({ at: Date.now() })
}

export const useLastSyncedAt = () => lastSynced((s) => s.at)
