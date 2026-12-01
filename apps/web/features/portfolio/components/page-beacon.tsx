"use client"

import * as React from "react"

import { env } from "@/lib/env"

/**
 * Tells the API about a page view or a Hire me open (ADR-0023): no
 * cookies, no identifiers; the API keeps counts per day. Fire and forget.
 */
export function sendPageEvent(handle: string, kind: "view" | "hire_open") {
  const url = `${env.NEXT_PUBLIC_API_URL}/v1/public/portfolio/${handle}/event`
  const body = JSON.stringify({ kind })
  // Not sendBeacon: a JSON body to another origin needs a CORS preflight,
  // which beacons can't do. keepalive lets it finish if the page closes.
  void fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    keepalive: true,
    credentials: "omit",
  }).catch(() => undefined)
}

/** Counts one view when the public page has loaded. */
export function PageBeacon({ handle }: { handle: string }) {
  React.useEffect(() => {
    sendPageEvent(handle, "view")
  }, [handle])
  return null
}
