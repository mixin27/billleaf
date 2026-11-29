import { describe, expect, it, vi } from "vitest"

vi.mock("../../modules/running-timer", () => ({ RunningTimer: null }))
vi.mock("react-native", () => ({ Platform: { OS: "android" } }))

const { timerNotificationContent } =
  await import("./running-timer-notification")

const entry = {
  id: "0193-abc",
  description: "  Logo concepts ",
  projectName: "Rebrand",
  taskTitle: "Design",
  startedAt: "2026-11-29T03:00:00.000Z",
}

describe("timerNotificationContent", () => {
  it("shows what you're doing, the project and task, and when it started", () => {
    expect(timerNotificationContent(entry)).toEqual({
      title: "Logo concepts",
      text: "Rebrand: Design",
      startedAt: Date.parse("2026-11-29T03:00:00.000Z"),
      openUrl: "billleaf://timer",
      stopUrl: "billleaf://timer?stop=0193-abc",
    })
  })

  it("says so when there's no description or project", () => {
    const c = timerNotificationContent({
      ...entry,
      description: null,
      projectName: null,
      taskTitle: null,
    })
    expect(c.title).toBe("No description")
    expect(c.text).toBe("No project")
  })

  it("leaves out a missing task", () => {
    expect(timerNotificationContent({ ...entry, taskTitle: null }).text).toBe(
      "Rebrand"
    )
  })
})
