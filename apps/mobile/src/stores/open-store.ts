import { create } from "zustand"

/**
 * A screen to open once a workspace is active: a tapped push or inbox
 * item in another workspace switches first, then opens (the screens only
 * exist with a workspace). `useNotificationResponse` does the opening.
 */
export const useOpenStore = create<{
  pending: { workspaceId: string; path: string } | null
  open: (workspaceId: string, path: string) => void
  clear: () => void
}>((set) => ({
  pending: null,
  open: (workspaceId, path) => set({ pending: { workspaceId, path } }),
  clear: () => set({ pending: null }),
}))
