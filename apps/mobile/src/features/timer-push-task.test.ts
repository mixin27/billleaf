import { describe, expect, it, vi } from "vitest"

vi.mock("expo-notifications", () => ({ registerTaskAsync: vi.fn() }))
vi.mock("expo-task-manager", () => ({ defineTask: vi.fn() }))
vi.mock("@/lib/api", () => ({ api: {}, unwrap: vi.fn() }))
vi.mock("@/lib/query-client", () => ({ queryClient: {} }))
vi.mock("@/lib/running-timer-notification", () => ({
  available: false,
  hideRunningTimer: vi.fn(),
  showRunningTimer: vi.fn(),
}))
vi.mock("@/stores/reminder-settings", () => ({ useReminderSettings: {} }))
vi.mock("@/stores/workspace-store", () => ({ useWorkspaceStore: {} }))
vi.mock("./time", () => ({ timeKeys: {} }))

const { timerPushData } = await import("./timer-push-task")

describe("timerPushData", () => {
  const push = { type: "timer.changed", workspaceId: "ws-1", runningId: "e-1" }
  const found = { type: "timer.changed", workspaceId: "ws-1", runningId: "e-1" }

  it("finds the data as an object (iOS)", () => {
    expect(timerPushData({ data: push })).toEqual(found)
    expect(
      timerPushData({ data: { ...push, runningId: null } })?.runningId
    ).toBeNull()
  })

  it("finds it as JSON inside the Android payload", () => {
    expect(
      timerPushData({ data: { body: JSON.stringify(push), title: "" } })
    ).toEqual(found)
    expect(
      timerPushData({ data: { dataString: JSON.stringify(push) } })
    ).toEqual(found)
  })

  it("ignores other pushes", () => {
    expect(timerPushData({ data: { type: "quote.answered" } })).toBeNull()
    expect(timerPushData("not json")).toBeNull()
    expect(timerPushData(undefined)).toBeNull()
  })
})
