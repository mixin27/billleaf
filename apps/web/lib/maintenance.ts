import { MAINTENANCE_ERROR_CODE } from "@workspace/contracts"
import { create } from "zustand"

export interface MaintenanceInfo {
  message: string | null
  until: string | null
}

interface MaintenanceState {
  /** Set while the API says it's down for maintenance. */
  info: MaintenanceInfo | null
  set: (info: MaintenanceInfo | null) => void
}

export const useMaintenanceStore = create<MaintenanceState>()((set) => ({
  info: null,
  set: (info) => set({ info }),
}))

/** Called with every 503: switches the app to its maintenance screen. */
export async function noticeMaintenance(response: Response) {
  try {
    const body = (await response.clone().json()) as {
      code?: string
      detail?: string
      until?: string | null
    }
    if (body?.code !== MAINTENANCE_ERROR_CODE) return
    useMaintenanceStore
      .getState()
      .set({ message: body.detail ?? null, until: body.until ?? null })
  } catch {
    // Not JSON: an ordinary 503 from a proxy.
  }
}
