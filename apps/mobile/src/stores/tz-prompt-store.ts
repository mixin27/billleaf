import * as SecureStore from "expo-secure-store"
import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"

/** Workspaces whose "switch time zone?" card was answered on this phone. */
export const useTzPromptStore = create<{
  answered: string[]
  answer: (workspaceId: string) => void
}>()(
  persist(
    (set) => ({
      answered: [],
      answer: (id) =>
        set((s) => ({ answered: [...new Set([...s.answered, id])] })),
    }),
    {
      name: "billleaf.tz-prompt",
      storage: createJSONStorage(() => ({
        getItem: (k) => SecureStore.getItemAsync(k),
        setItem: (k, v) => SecureStore.setItemAsync(k, v),
        removeItem: (k) => SecureStore.deleteItemAsync(k),
      })),
    }
  )
)
