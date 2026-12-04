import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("expo-constants", () => ({ default: { expoConfig: {} } }))
vi.mock("react-native", () => ({ Platform: { OS: "android" } }))
vi.mock("./auth-client", () => ({ authClient: { getCookie: () => null } }))
vi.mock("./config", () => ({ API_URL: "https://api.example.test" }))
vi.mock("./last-synced", () => ({ markSynced: vi.fn() }))
const noticeMaintenance = vi.fn()
vi.mock("./maintenance", () => ({ noticeMaintenance }))
vi.mock("./push-token", () => ({ getPushToken: () => null }))
vi.mock("./retry", () => ({ requestTimeout: () => 10_000 }))

const { api } = await import("./api")

/**
 * React Native's fetch resolves with its own response object, which isn't
 * `instanceof` the global Response: openapi-fetch refuses one returned from
 * a middleware.
 */
function nativeResponse(status: number, body: unknown) {
  const text = JSON.stringify(body)
  const make = (): Record<string, unknown> => ({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => JSON.parse(text),
    text: async () => text,
    clone: () => make(),
  })
  return make()
}

describe("api client", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    noticeMaintenance.mockClear()
  })

  it("works with React Native's responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => nativeResponse(200, { ok: true }))
    )
    const res = await api.GET("/v1/public/status")
    expect(res.error).toBeUndefined()
    expect(res.data).toEqual({ ok: true })
  })

  it("still notices maintenance", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => nativeResponse(503, { code: "maintenance" }))
    )
    await api.GET("/v1/public/status")
    expect(noticeMaintenance).toHaveBeenCalledOnce()
  })
})
