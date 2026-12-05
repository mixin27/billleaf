import { beforeEach, describe, expect, it, vi } from "vitest"

type Listener = (t: { type: string; data: string }) => void
const listeners = new Set<Listener>()
let deviceToken = "fcm-1"
const post = vi.fn(async () => ({ data: undefined, error: undefined }))

// Like Android: getting the Expo token also reports the device token to
// the push-token listeners.
vi.mock("expo-notifications", () => ({
  AndroidImportance: { DEFAULT: 3 },
  setNotificationChannelAsync: vi.fn(async () => null),
  getPermissionsAsync: vi.fn(async () => ({ granted: true })),
  requestPermissionsAsync: vi.fn(async () => ({ granted: true })),
  getExpoPushTokenAsync: vi.fn(async () => {
    for (const l of listeners) l({ type: "android", data: deviceToken })
    return { type: "expo", data: `ExponentPushToken[${deviceToken}]` }
  }),
  addPushTokenListener: vi.fn((l: Listener) => {
    listeners.add(l)
    return { remove: () => listeners.delete(l) }
  }),
}))
vi.mock("expo-constants", () => ({
  default: {
    easConfig: { projectId: "project-1" },
    expoConfig: { version: "1.0.0" },
    deviceName: "Pixel",
  },
}))
vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(async () => null),
  setItemAsync: vi.fn(async () => {}),
  deleteItemAsync: vi.fn(async () => {}),
}))
vi.mock("react-native", () => ({ Platform: { OS: "android" } }))
vi.mock("@/lib/api", () => ({
  api: { POST: post, DELETE: vi.fn() },
  unwrap: async (p: Promise<unknown>) => p,
}))
vi.mock("@/lib/push-token", () => ({ setPushToken: vi.fn() }))

const { isPushData, onPushTokenChange, registerForPush } =
  await import("./push")

const settle = () => new Promise((r) => setTimeout(r, 20))

describe("push registration", () => {
  beforeEach(() => {
    listeners.clear()
    post.mockClear()
    deviceToken = "fcm-1"
  })

  it("registers once, though getting the token reports it again", async () => {
    const stop = onPushTokenChange()
    await Promise.all([registerForPush(), registerForPush()])
    await settle()
    expect(post).toHaveBeenCalledTimes(1)
    await registerForPush()
    await settle()
    expect(post).toHaveBeenCalledTimes(1)
    stop()
  })

  it("registers the new token when the OS rotates it", async () => {
    const stop = onPushTokenChange()
    await registerForPush()
    await settle()
    const before = post.mock.calls.length
    deviceToken = "fcm-2"
    for (const l of listeners) l({ type: "android", data: deviceToken })
    await settle()
    expect(post).toHaveBeenCalledTimes(before + 1)
    expect(post.mock.calls.at(-1)).toEqual([
      "/v1/me/push-devices",
      expect.objectContaining({
        body: expect.objectContaining({ token: "ExponentPushToken[fcm-2]" }),
      }),
    ])
    stop()
  })
})

describe("isPushData", () => {
  it("takes workspace pushes and Billleaf's own (no workspace)", () => {
    const ws = { id: "w1", slug: "acme", name: "Acme" }
    expect(
      isPushData({ type: "quote.answered", path: "/", workspace: ws })
    ).toBe(true)
    expect(
      isPushData({ type: "platform.announcement", path: null, workspace: null })
    ).toBe(true)
    expect(isPushData({ type: "quote.answered", path: "/" })).toBe(false)
    expect(isPushData({ workspace: ws })).toBe(false)
    expect(isPushData(null)).toBe(false)
  })
})
