import { randomUUID } from "node:crypto"

import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { Client, startApp, type TestApp } from "./harness.js"

let t: TestApp

beforeAll(async () => {
  t = await startApp()
})

afterAll(async () => {
  await t?.close()
})

const minutesAgo = (m: number) =>
  new Date(Date.now() - m * 60_000).toISOString()

describe("time entries made offline (ADR-0020, O2)", () => {
  it("takes a timer started and stopped offline, once, at the device's times", async () => {
    const owner = new Client(t)
    await owner.signUp("Offline Tracker")
    await owner.createWorkspace("Offline Studio")

    // Started 30 minutes ago on the phone; sent twice.
    const id = randomUUID()
    const start = { id, description: "On the train", startedAt: minutesAgo(30) }
    const first = await owner.post("/v1/time-entries/start", start)
    expect(first.status).toBe(201)
    expect(first.body).toMatchObject({ id, isRunning: true })
    expect(Date.parse(first.body.startedAt)).toBe(Date.parse(start.startedAt))
    const again = await owner.post("/v1/time-entries/start", start)
    expect(again.body.id).toBe(id)
    expect((await owner.get("/v1/time-entries/running")).body.entry.id).toBe(id)

    // Stopped 10 minutes ago: 20 minutes tracked. Sent again: unchanged.
    const stop = { id, endedAt: minutesAgo(10) }
    const stopped = await owner.post("/v1/time-entries/stop", stop)
    expect(stopped.status).toBe(200)
    expect(stopped.body.durationSeconds).toBeGreaterThanOrEqual(20 * 60 - 1)
    expect(stopped.body.durationSeconds).toBeLessThanOrEqual(20 * 60 + 1)
    const stoppedAgain = await owner.post("/v1/time-entries/stop", stop)
    expect(stoppedAgain.status).toBe(200)
    expect(stoppedAgain.body.updatedAt).toBe(stopped.body.updatedAt)

    // A stop with no body at all (today's web and apps) still works.
    await owner.post("/v1/time-entries/start", { description: "Online" })
    const bare = await t.app.inject({
      method: "POST",
      url: "/v1/time-entries/stop",
      headers: owner.headers(),
    })
    expect(bare.statusCode).toBe(200)

    // A queued stop never stops a different (newer) timer.
    const newer = await owner.post("/v1/time-entries/start", {
      description: "Newer",
    })
    const stale = await owner.post("/v1/time-entries/stop", {
      id: randomUUID(),
    })
    expect(stale.status).toBe(409)
    expect(stale.body.code).toBe("no_timer")
    expect((await owner.get("/v1/time-entries/running")).body.entry.id).toBe(
      newer.body.id
    )

    // An offline start older than the running timer doesn't cut it short.
    const older = await owner.post("/v1/time-entries/start", {
      id: randomUUID(),
      startedAt: minutesAgo(60),
    })
    expect(older.status).toBe(409)
    expect(older.body.code).toBe("timer_started_elsewhere")

    // Device times can't be in the future or more than a day old.
    const future = await owner.post("/v1/time-entries/stop", {
      endedAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    })
    expect(future.status).toBe(400)
    const ancient = await owner.post("/v1/time-entries/start", {
      startedAt: minutesAgo(25 * 60),
    })
    expect(ancient.status).toBe(400)
  })

  it("logs offline time once, and refuses stale edits and deletes", async () => {
    const owner = new Client(t)
    await owner.signUp("Offline Logger")
    await owner.createWorkspace("Offline Logs")

    const id = randomUUID()
    const log = {
      id,
      description: "Site visit",
      entryDate: "2026-11-30",
      durationMinutes: 45,
    }
    const first = await owner.post("/v1/time-entries", log)
    expect(first.status).toBe(201)
    expect(first.body).toMatchObject({ id, durationSeconds: 45 * 60 })
    expect(typeof first.body.updatedAt).toBe("string")
    const again = await owner.post("/v1/time-entries", log)
    expect(again.body.id).toBe(id)
    const week = await owner.get(
      "/v1/time-entries?from=2026-11-30&to=2026-11-30&memberId=me"
    )
    expect(week.body.items).toHaveLength(1)

    // The same id from another workspace is refused, without details.
    const other = new Client(t)
    await other.signUp("Someone Else")
    await other.createWorkspace("Elsewhere")
    const taken = await other.post("/v1/time-entries", log)
    expect(taken.status).toBe(409)
    expect(taken.body.code).toBe("time_entry_id_taken")

    // Edit from the current copy: fine; from the old copy: refused.
    const edited = await owner.patch(`/v1/time-entries/${id}`, {
      description: "Site visit (client)",
      expectedUpdatedAt: first.body.updatedAt,
    })
    expect(edited.status).toBe(200)
    const stale = await owner.patch(`/v1/time-entries/${id}`, {
      description: "Older edit",
      expectedUpdatedAt: first.body.updatedAt,
    })
    expect(stale.status).toBe(409)
    expect(stale.body.code).toBe("time_entry_changed")
    const staleDelete = await owner.del(
      `/v1/time-entries/${id}?expectedUpdatedAt=${encodeURIComponent(first.body.updatedAt)}`
    )
    expect(staleDelete.status).toBe(409)

    // Deleting twice is fine.
    expect((await owner.del(`/v1/time-entries/${id}`)).status).toBe(204)
    expect((await owner.del(`/v1/time-entries/${id}`)).status).toBe(204)
  })
})
