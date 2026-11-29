import { onlineManager } from "@tanstack/react-query"
import { afterEach, describe, expect, it } from "vitest"

import { ApiError } from "./api-error"
import {
  autoRetries,
  autoRetryDelay,
  queryRetryDelay,
  requestTimeout,
  shouldRetryQuery,
} from "./retry"

const api = (status: number) => new ApiError(status, undefined)
const stalled = Object.assign(new Error("Aborted"), { name: "AbortError" })
const dropped = new TypeError("Network request failed")

afterEach(() => onlineManager.setOnline(true))

describe("requestTimeout", () => {
  it("drops a stuck read sooner than a save", () => {
    expect(requestTimeout("GET")).toBe(12_000)
    expect(requestTimeout("get")).toBe(12_000)
    expect(requestTimeout("POST")).toBe(25_000)
    expect(requestTimeout("PATCH")).toBe(25_000)
  })
})

describe("shouldRetryQuery", () => {
  it("retries a stall, a dropped connection or a server fault twice", () => {
    for (const err of [stalled, dropped, api(500), api(502), api(504)]) {
      expect(shouldRetryQuery(0, err)).toBe(true)
      expect(shouldRetryQuery(1, err)).toBe(true)
      expect(shouldRetryQuery(2, err)).toBe(false)
    }
  })

  it("retries a request timeout and rate limiting", () => {
    expect(shouldRetryQuery(0, api(408))).toBe(true)
    expect(shouldRetryQuery(0, api(429))).toBe(true)
  })

  it("never retries what asking again won't change", () => {
    for (const s of [400, 401, 403, 404, 409, 422])
      expect(shouldRetryQuery(0, api(s))).toBe(false)
  })
})

describe("queryRetryDelay", () => {
  it("waits 1 s, 2 s, then caps at 8 s", () => {
    expect(queryRetryDelay(0)).toBe(1000)
    expect(queryRetryDelay(1)).toBe(2000)
    expect(queryRetryDelay(5)).toBe(8000)
  })
})

describe("autoRetries", () => {
  it("keeps trying after a stall or a server fault", () => {
    expect(autoRetries(stalled)).toBe(true)
    expect(autoRetries(dropped)).toBe(true)
    expect(autoRetries(api(503))).toBe(true)
  })

  it("leaves offline to the reconnect, and never repeats a refusal", () => {
    onlineManager.setOnline(false)
    expect(autoRetries(dropped)).toBe(false)
    onlineManager.setOnline(true)
    for (const s of [401, 403, 404, 422, 429])
      expect(autoRetries(api(s))).toBe(false)
  })
})

describe("autoRetryDelay", () => {
  it("backs off from 10 s to a minute", () => {
    expect([0, 1, 2, 3, 4].map(autoRetryDelay)).toEqual([
      10_000, 20_000, 40_000, 60_000, 60_000,
    ])
  })
})
