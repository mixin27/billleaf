import { ApiError, errorKind } from "./api-error"

/**
 * How the app rides out a bad connection. The route to Billleaf sometimes
 * stalls for a few seconds; a fresh attempt usually gets straight through,
 * so reads give up on a stuck request sooner and try again quietly.
 */

/**
 * How long one request may wait for an answer. Reads are safe to repeat, so
 * a stuck one is dropped sooner and retried; a save gets longer, because it
 * isn't repeated on its own.
 */
export function requestTimeout(method: string): number {
  const m = method.toUpperCase()
  return m === "GET" || m === "HEAD" ? 12_000 : 25_000
}

/** Whether trying the same query again can help, and how often. */
export function shouldRetryQuery(failureCount: number, error: unknown) {
  if (error instanceof ApiError) {
    const s = error.status
    // Asking again gets the same answer: auth, permission, not found, input.
    if (s >= 400 && s < 500 && s !== 408 && s !== 429) return false
  }
  // Offline queries pause instead (onlineManager), so this is a connection
  // that stalled or dropped, a server fault, or something unexpected.
  return failureCount < 2
}

/** Worth trying again on its own later (a stall or a server fault)? */
export function autoRetries(error: unknown): boolean {
  const k = errorKind(error)
  return (
    k === "unreachable" || k === "timeout" || k === "server" || k === "unknown"
  )
}

/** Wait before each quiet retry: 1 s, then 2 s, up to 8 s. */
export function queryRetryDelay(attempt: number): number {
  return Math.min(1000 * 2 ** attempt, 8000)
}

/**
 * While a screen shows a "couldn't load" state, it tries again on its own
 * after 10 s, 20 s, 40 s, then every minute, so a passing hiccup clears
 * without a tap.
 */
export function autoRetryDelay(attempt: number): number {
  return Math.min(10_000 * 2 ** attempt, 60_000)
}
