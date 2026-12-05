import { type QueryClient, useQueryClient } from "@tanstack/react-query"
import { parseRealtimeEvent, type RealtimeEvent } from "@workspace/contracts"
import { fetch as streamingFetch } from "expo/fetch"
import * as React from "react"
import { AppState } from "react-native"

import { apiHeaders } from "@/lib/api"
import { API_URL } from "@/lib/config"
import { sseParser } from "@/lib/sse"

import { applyUnread, inboxKeys } from "./inbox"
import { timeKeys } from "./time"

/** Wait this long before reconnecting a dropped stream. */
const RETRY_MS = 5000

/**
 * A timer change from another device: the running timer as it is now goes
 * straight into the cache (the timer screen, the mini-player and the
 * notification follow), and lists that include it refresh.
 */
export function applyTimerEvent(
  qc: QueryClient,
  event: Extract<RealtimeEvent, { type: "timer" }>
) {
  qc.setQueryData(timeKeys.running(event.workspaceId), event.running)
  void qc.invalidateQueries({
    predicate: (q) =>
      q.queryKey[0] === "time" &&
      q.queryKey[1] === event.workspaceId &&
      q.queryKey[2] !== "running",
  })
}

/**
 * While the app is in front, a live stream (ADR-0025) keeps the timer in
 * step with the web and your other phones within a second. It closes in
 * the background (a silent push takes over there) and reconnects after a
 * drop; after a reconnect the timer is fetched once in case something
 * was missed. It also keeps the notification badge current (ADR-0031).
 */
export function useTimerLiveSync(enabled: boolean) {
  const qc = useQueryClient()
  React.useEffect(() => {
    if (!enabled) return
    let ac: AbortController | null = null
    let retry: ReturnType<typeof setTimeout> | null = null
    let connected = false

    const stop = () => {
      if (retry) clearTimeout(retry)
      retry = null
      ac?.abort()
      ac = null
    }
    const connect = async () => {
      stop()
      const mine = new AbortController()
      ac = mine
      try {
        const headers = await apiHeaders()
        delete headers["x-workspace-id"]
        const res = await streamingFetch(`${API_URL}/v1/realtime/stream`, {
          headers,
          signal: mine.signal,
        })
        if (!res.ok || !res.body) throw new Error(`stream ${res.status}`)
        if (connected) {
          void qc.invalidateQueries({
            predicate: (q) =>
              q.queryKey[0] === "time" && q.queryKey[2] === "running",
          })
          void qc.invalidateQueries({ queryKey: inboxKeys.all })
        }
        connected = true
        const feed = sseParser()
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          for (const data of feed(value)) {
            const event = parseRealtimeEvent(data)
            if (event?.type === "timer") applyTimerEvent(qc, event)
            else if (event?.type === "notifications")
              applyUnread(qc, event.unread)
          }
        }
      } catch {
        // Dropped, offline or closed on purpose.
      }
      if (ac === mine && !mine.signal.aborted)
        retry = setTimeout(() => void connect(), RETRY_MS)
    }

    if (AppState.currentState === "active") void connect()
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void connect()
      else stop()
    })
    return () => {
      sub.remove()
      stop()
    }
  }, [enabled, qc])
}
