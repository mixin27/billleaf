import { describe, expect, it } from "vitest"

import { pathOf, type RequestLogLine, requestLogLevel } from "./request-log.js"

const line = (over: Partial<RequestLogLine>): RequestLogLine => ({
  method: "GET",
  path: "/v1/projects",
  status: 200,
  ms: 40,
  reqId: "req-1",
  ...over,
})

describe("requestLogLevel", () => {
  it("logs a normal request as info", () => {
    expect(requestLogLevel(line({}))).toBe("info")
    expect(requestLogLevel(line({ status: 404 }))).toBe("info")
  })

  it("warns about a slow request", () => {
    expect(requestLogLevel(line({ ms: 2000 }))).toBe("warn")
  })

  it("reports a server fault as an error, slow or not", () => {
    expect(requestLogLevel(line({ status: 500 }))).toBe("error")
    expect(requestLogLevel(line({ status: 503, ms: 9000 }))).toBe("error")
  })

  it("skips health checks", () => {
    expect(requestLogLevel(line({ path: "/health/live" }))).toBeNull()
  })
})

describe("pathOf", () => {
  it("drops the query string", () => {
    expect(pathOf("/api/auth/verify-email?token=secret")).toBe(
      "/api/auth/verify-email"
    )
    expect(pathOf("/v1/me")).toBe("/v1/me")
  })
})
