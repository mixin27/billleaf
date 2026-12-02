import * as SecureStore from "expo-secure-store"
import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"

import type { TimePeriod } from "@/lib/home"
import type { SavedSection } from "@/lib/home-sections"
import type { WalletPeriod } from "@/lib/home-wallet"
import type { QuickActionKey } from "@/lib/quick-actions"

/**
 * Home's choices, kept on this phone: the sections' order and which show
 * (null = the default), the quick actions you picked (null = the defaults
 * for your role), the period the time card shows, and the
 * cashbook card's book (null = All), period and the books All leaves out
 * (money also recorded in another book, so it isn't counted twice).
 */
export const useHomeStore = create<{
  sections: SavedSection[] | null
  quickActions: QuickActionKey[] | null
  period: TimePeriod
  walletBook: string | null
  walletPeriod: WalletPeriod
  walletExcluded: string[]
  setSections: (s: SavedSection[] | null) => void
  setQuickActions: (keys: QuickActionKey[] | null) => void
  setPeriod: (p: TimePeriod) => void
  setWalletBook: (id: string | null) => void
  setWalletPeriod: (p: WalletPeriod) => void
  setCounted: (id: string, counted: boolean) => void
}>()(
  persist(
    (set) => ({
      sections: null,
      quickActions: null,
      period: "week",
      walletBook: null,
      walletPeriod: "this_month",
      walletExcluded: [],
      setSections: (sections) => set({ sections }),
      setQuickActions: (quickActions) => set({ quickActions }),
      setPeriod: (period) => set({ period }),
      setWalletBook: (walletBook) => set({ walletBook }),
      setWalletPeriod: (walletPeriod) => set({ walletPeriod }),
      setCounted: (id, counted) =>
        set((s) => ({
          walletExcluded: counted
            ? s.walletExcluded.filter((x) => x !== id)
            : [...new Set([...s.walletExcluded, id])],
        })),
    }),
    {
      name: "billleaf.home",
      storage: createJSONStorage(() => ({
        getItem: (k) => SecureStore.getItemAsync(k),
        setItem: (k, v) => SecureStore.setItemAsync(k, v),
        removeItem: (k) => SecureStore.deleteItemAsync(k),
      })),
      partialize: (s) => ({
        sections: s.sections,
        quickActions: s.quickActions,
        period: s.period,
        walletBook: s.walletBook,
        walletPeriod: s.walletPeriod,
        walletExcluded: s.walletExcluded,
      }),
    }
  )
)
