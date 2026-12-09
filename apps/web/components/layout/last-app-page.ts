"use client"

import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"

/** The last page outside settings, for "Back to …" (this tab only). */
export const useLastAppPage = create<{
  url: string | null
  set: (url: string) => void
}>()(
  persist((set) => ({ url: null, set: (url) => set({ url }) }), {
    name: "billleaf.last-app-page",
    storage: createJSONStorage(() => sessionStorage),
  })
)
