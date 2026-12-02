import { create } from "zustand"

/** Whether the live stream is up; the timer polls only while it isn't. */
export const useLiveStatus = create<{ live: boolean }>(() => ({ live: false }))
