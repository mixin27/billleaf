/**
 * One line per request: method, route, status and how long the API took.
 * Slow requests are warnings and server faults errors, so a stall can be
 * told apart from a slow network (the API's own time is `ms`).
 *
 * Logged from Fastify's `onResponse` hook rather than pino-http, whose Nest
 * middleware never runs under this Fastify setup.
 */

/** Slower than this and the line is a warning. */
export const SLOW_MS = 2000

export interface RequestLogLine {
  method: string
  /** The path without its query string (which may carry tokens). */
  path: string
  /** The matched route pattern, e.g. `/v1/projects/:id`. */
  route?: string
  status: number
  ms: number
  reqId: string
  /** Cloudflare's id for the request, to match against its logs. */
  ray?: string
}

export type RequestLogLevel = "info" | "warn" | "error" | null

/** How loudly to log a request; `null` skips it (health checks). */
export function requestLogLevel(line: RequestLogLine): RequestLogLevel {
  if (line.path.startsWith("/health")) return null
  if (line.status >= 500) return "error"
  if (line.ms >= SLOW_MS) return "warn"
  return "info"
}

/** Strip the query string. */
export function pathOf(url: string): string {
  const q = url.indexOf("?")
  return q === -1 ? url : url.slice(0, q)
}
