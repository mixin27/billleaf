import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { Client, startApp, type TestApp } from "./harness.js"

let t: TestApp

beforeAll(async () => {
  t = await startApp()
})

afterAll(async () => {
  await t?.close()
})

describe("workspace time zone", () => {
  it("refuses unknown zones, and files time by the workspace's day", async () => {
    const owner = new Client(t)
    await owner.signUp("Zone Owner")
    await owner.createWorkspace("Zone Studio")

    const bad = await owner.patch("/v1/workspace", { timezone: "Asia/Nowhere" })
    expect(bad.status).toBe(422)
    expect((await owner.get("/v1/workspace")).body.timezone).toBe("UTC")

    // 20:00 UTC on the 15th is 02:30 on the 16th in Yangon.
    const at = {
      startedAt: "2026-01-15T20:00:00.000Z",
      endedAt: "2026-01-15T21:00:00.000Z",
    }
    const utc = await owner.post("/v1/time-entries", at)
    expect(utc.status, JSON.stringify(utc.body)).toBe(201)
    expect(utc.body.entryDate).toBe("2026-01-15")

    const ok = await owner.patch("/v1/workspace", { timezone: "Asia/Yangon" })
    expect(ok.status).toBe(200)
    expect(ok.body.timezone).toBe("Asia/Yangon")
    const yangon = await owner.post("/v1/time-entries", {
      startedAt: "2026-01-15T22:00:00.000Z",
      endedAt: "2026-01-15T23:00:00.000Z",
    })
    expect(yangon.status, JSON.stringify(yangon.body)).toBe(201)
    expect(yangon.body.entryDate).toBe("2026-01-16")
  })
})
