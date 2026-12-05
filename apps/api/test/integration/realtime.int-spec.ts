import type { AddressInfo } from "node:net"

import { getQueueToken } from "@nestjs/bullmq"
import { PUSH_TOKEN_HEADER, type RealtimeEvent } from "@workspace/contracts"
import type { Queue } from "bullmq"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { QUEUES } from "../../src/core/queue/queue.module.js"
import type { SilentPushJob } from "../../src/modules/realtime/realtime.service.js"
import { Client, startApp, type TestApp } from "./harness.js"

let t: TestApp
let base: string

beforeAll(async () => {
  t = await startApp()
  // A real port: a stream can't go through `inject`.
  await t.app.listen({ port: 0, host: "127.0.0.1" })
  const addr = t.app.getHttpServer().address() as AddressInfo
  base = `http://127.0.0.1:${addr.port}`
})

afterAll(async () => {
  await t?.close()
})

/** Reads Server-Sent Events off a fetch response, one at a time. */
function sse(res: Response) {
  const reader = res.body!.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  const blocks: string[] = []
  async function block(): Promise<string> {
    while (!blocks.length) {
      const { value, done } = await reader.read()
      if (done) throw new Error("stream ended")
      buffer += decoder.decode(value, { stream: true })
      const parts = buffer.split("\n\n")
      buffer = parts.pop()!
      blocks.push(...parts)
    }
    return blocks.shift()!
  }
  return {
    /** The next block (comments included). */
    block,
    /** The next event, skipping comments (heartbeats). */
    async event(): Promise<Extract<RealtimeEvent, { type: "timer" }>> {
      for (;;) {
        const b = await block()
        const data = b
          .split("\n")
          .filter((l) => l.startsWith("data: "))
          .map((l) => l.slice(6))
          .join("\n")
        if (data) return JSON.parse(data)
      }
    },
  }
}

const within = <T>(p: Promise<T>, ms = 5000) =>
  Promise.race([
    p,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("timed out waiting for an event")), ms)
    ),
  ])

describe("live updates (ADR-0025)", () => {
  it("streams your timer to your other apps and pushes your other phones", async () => {
    const owner = new Client(t)
    await owner.signUp("Live Tracker")
    const ws = await owner.createWorkspace("Live Studio")

    // Signed out: no stream.
    const anon = await fetch(`${base}/v1/realtime/stream`)
    expect(anon.status).toBe(401)
    await anon.body?.cancel()

    const ac = new AbortController()
    const res = await fetch(`${base}/v1/realtime/stream`, {
      headers: owner.headers(),
      signal: ac.signal,
    })
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toContain("text/event-stream")
    expect(res.headers.get("access-control-allow-origin")).toBe(
      "http://localhost:3000"
    )
    const stream = sse(res)
    expect(await within(stream.block())).toContain(": connected")

    // Two phones; the one that starts the timer isn't pushed its own change.
    const phoneA = "ExponentPushToken[live-a]"
    const phoneB = "ExponentPushToken[live-b]"
    for (const token of [phoneA, phoneB])
      await owner.post("/v1/me/push-devices", { token, platform: "android" })

    const started = await owner.request(
      "POST",
      "/v1/time-entries/start",
      { description: "Live" },
      { [PUSH_TOKEN_HEADER]: phoneA }
    )
    expect(started.status).toBe(201)
    const onStart = await within(stream.event())
    expect(onStart).toMatchObject({
      type: "timer",
      workspaceId: ws.id,
      running: { id: started.body.id, description: "Live", isRunning: true },
    })

    const queue = t.app.get<Queue>(getQueueToken(QUEUES.push))
    // Any state: a local dev worker on the same Valkey may have sent it.
    const silent = (
      await queue.getJobs([
        "waiting",
        "delayed",
        "prioritized",
        "active",
        "completed",
        "failed",
      ])
    )
      .filter((j) => j.name === "silent")
      .map((j) => j.data as SilentPushJob)
      .filter((d) => d.data.workspaceId === ws.id)
    expect(silent).toHaveLength(1)
    expect(silent[0]).toMatchObject({
      tokens: [phoneB],
      data: { type: "timer.changed", runningId: started.body.id },
    })

    // Editing and stopping it follow too.
    await owner.patch("/v1/time-entries/running", { description: "Live 2" })
    expect((await within(stream.event())).running).toMatchObject({
      description: "Live 2",
    })
    await owner.post("/v1/time-entries/stop")
    expect(await within(stream.event())).toMatchObject({
      type: "timer",
      running: null,
    })

    // Someone else's timer never reaches this stream.
    const other = new Client(t)
    await other.signUp("Someone Else")
    await other.createWorkspace("Elsewhere")
    await other.post("/v1/time-entries/start", { description: "Not yours" })
    await owner.post("/v1/time-entries/start", { description: "Mine" })
    expect((await within(stream.event())).running).toMatchObject({
      description: "Mine",
    })
    ac.abort()
  })
})
