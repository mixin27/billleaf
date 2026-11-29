import { requireOptionalNativeModule } from "expo"

export type ShowOptions = {
  title: string
  text: string
  /** ms since the epoch; the notification's clock counts from it. */
  startedAt: number
  openUrl: string
  stopUrl: string
  stopLabel?: string
  publicTitle?: string
  channelName?: string
  channelDescription?: string
  color?: string
}

type RunningTimerNative = {
  show(options: ShowOptions): boolean
  hide(): void
}

/**
 * Android (ongoing notification) and iOS (Live Activity); `null` elsewhere
 * (and in tests or Expo Go).
 */
export const RunningTimer =
  requireOptionalNativeModule<RunningTimerNative>("RunningTimer")
