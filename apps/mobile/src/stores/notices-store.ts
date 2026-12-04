import * as SecureStore from "expo-secure-store"
import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"

/** Notices you dismissed on this phone (only ids still live are kept). */
export const useNoticesStore = create<{
  dismissed: string[]
  dismiss: (id: string, live: string[]) => void
}>()(
  persist(
    (set) => ({
      dismissed: [],
      dismiss: (id, live) =>
        set((s) => ({
          dismissed: [...s.dismissed.filter((x) => live.includes(x)), id],
        })),
    }),
    {
      name: "billleaf.notices",
      storage: createJSONStorage(() => ({
        getItem: (k) => SecureStore.getItemAsync(k),
        setItem: (k, v) => SecureStore.setItemAsync(k, v),
        removeItem: (k) => SecureStore.deleteItemAsync(k),
      })),
    }
  )
)
