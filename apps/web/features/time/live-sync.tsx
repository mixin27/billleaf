"use client"

import { useQueryClient } from "@tanstack/react-query"
import { parseRealtimeEvent } from "@workspace/contracts"
import * as React from "react"

import { notificationKeys } from "@/features/notifications"
import { env } from "@/lib/env"

import { timeKeys } from "./api/queries"
import { useLiveStatus } from "./live-status"

/** How long the stream may be down before the timer polls instead. */
const DOWN_MS = 60_000

/**
 * Keeps your timer in step with your other tabs and phones (ADR-0025),
 * and the notification badge current (ADR-0031):
 * one Server-Sent Events stream per tab. Each event carries the timer as
 * it is now, written straight into the cache; lists that show it refresh
 * in the background. Reconnects on its own; after a reconnect the timer
 * is fetched once in case something was missed. Renders nothing.
 */
export function TimerLiveSync() {
  const qc = useQueryClient()
  React.useEffect(() => {
    if (typeof EventSource === "undefined") return
    const source = new EventSource(
      `${env.NEXT_PUBLIC_API_URL}/v1/realtime/stream`,
      {
        withCredentials: true,
      }
    )
    let down: ReturnType<typeof setTimeout> | null = null
    let opened = false
    source.onopen = () => {
      if (down) clearTimeout(down)
      down = null
      useLiveStatus.setState({ live: true })
      // Back after a drop: anything could have happened meanwhile.
      if (opened) {
        void qc.invalidateQueries({
          predicate: (q) =>
            q.queryKey[0] === "time" && q.queryKey[2] === "running",
        })
        void qc.invalidateQueries({ queryKey: notificationKeys.all })
      }
      opened = true
    }
    source.onerror = () => {
      down ??= setTimeout(
        () => useLiveStatus.setState({ live: false }),
        DOWN_MS
      )
    }
    source.onmessage = (m) => {
      const event = parseRealtimeEvent(m.data)
      if (event?.type === "notifications") {
        qc.setQueryData(notificationKeys.unread, { unread: event.unread })
        void qc.invalidateQueries({ queryKey: notificationKeys.list })
        return
      }
      if (event?.type !== "timer") return
      qc.setQueryData(timeKeys.running(event.workspaceId), event.running)
      // The entries, timesheet and summaries that include it.
      void qc.invalidateQueries({
        predicate: (q) =>
          q.queryKey[0] === "time" &&
          q.queryKey[1] === event.workspaceId &&
          q.queryKey[2] !== "running",
      })
    }
    return () => {
      if (down) clearTimeout(down)
      source.close()
      useLiveStatus.setState({ live: false })
    }
  }, [qc])
  return null
}
