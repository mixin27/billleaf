import { z } from "zod"

import { timeEntrySchema } from "../time/time.schema.js"

/**
 * Events on a signed-in user's live stream (GET /v1/realtime/stream,
 * ADR-0025). Each carries the new state, so a client writes it straight
 * into its cache instead of fetching again.
 */
export const realtimeEventSchema = z.discriminatedUnion("type", [
  z.object({
    /** Your timer started, stopped or changed, in `workspaceId`. */
    type: z.literal("timer"),
    workspaceId: z.string(),
    /** The running timer now, or null when none is running. */
    running: timeEntrySchema.nullable(),
  }),
  z.object({
    /** Your inbox changed (ADR-0031): something new, or read elsewhere. */
    type: z.literal("notifications"),
    unread: z.number().int(),
  }),
])
export type RealtimeEvent = z.infer<typeof realtimeEventSchema>

/** Parses one event's JSON; null for anything unknown (newer servers). */
export function parseRealtimeEvent(json: string): RealtimeEvent | null {
  try {
    const r = realtimeEventSchema.safeParse(JSON.parse(json))
    return r.success ? r.data : null
  } catch {
    return null
  }
}

/** The data-only push that tells your other phones about the timer. */
export const TIMER_PUSH = "timer.changed" as const

/**
 * Header a phone sends with its own push token, so the change it made
 * isn't pushed back to it.
 */
export const PUSH_TOKEN_HEADER = "x-push-token"
