"use client"

import * as React from "react"

const SCRIPT =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"

type TurnstileApi = {
  render: (
    el: HTMLElement,
    opts: {
      sitekey: string
      action?: string
      callback?: (token: string) => void
      "expired-callback"?: () => void
      "error-callback"?: () => void
      "refresh-expired"?: "auto" | "manual" | "never"
      appearance?: "always" | "execute" | "interaction-only"
    }
  ) => string
  reset: (id: string) => void
  remove: (id: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

let loading: Promise<TurnstileApi> | null = null

/** Loads Cloudflare's script once, only when a form needs it. */
function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script")
    s.src = SCRIPT
    s.async = true
    s.onload = () =>
      window.turnstile
        ? resolve(window.turnstile)
        : reject(new Error("turnstile"))
    s.onerror = () => {
      loading = null
      reject(new Error("turnstile"))
    }
    document.head.appendChild(s)
  })
  return loading
}

/**
 * Cloudflare Turnstile (ADR-0023), rendered explicitly into `ref` when
 * there's a site key. `token` is null until it passes; tokens are single
 * use, so call `reset` after a send that didn't go through.
 */
export function useTurnstile(siteKey: string | null, action: string) {
  const ref = React.useRef<HTMLDivElement>(null)
  const widget = React.useRef<string | null>(null)
  const [token, setToken] = React.useState<string | null>(null)
  const [failed, setFailed] = React.useState(false)

  React.useEffect(() => {
    setToken(null)
    setFailed(false)
    if (!siteKey) return
    let cancelled = false
    loadTurnstile()
      .then((ts) => {
        if (cancelled || !ref.current) return
        widget.current = ts.render(ref.current, {
          sitekey: siteKey,
          action,
          "refresh-expired": "auto",
          appearance: "interaction-only",
          callback: (t) => setToken(t),
          "expired-callback": () => setToken(null),
          "error-callback": () => setFailed(true),
        })
      })
      .catch(() => setFailed(true))
    return () => {
      cancelled = true
      if (widget.current) window.turnstile?.remove(widget.current)
      widget.current = null
    }
  }, [siteKey, action])

  const reset = React.useCallback(() => {
    setToken(null)
    if (widget.current) window.turnstile?.reset(widget.current)
  }, [])

  return { ref, token, failed, reset }
}
