import { Logger } from "@nestjs/common"
import { describe, expect, it, vi } from "vitest"

import {
  PushDeliveryService,
  RECEIPT_DELAY_MS,
} from "./push-delivery.service.js"
import type { PushProvider } from "./push.provider.js"

const job = {
  type: "quote.answered" as const,
  title: "Northwind accepted QUO-0001",
  body: "$480.00",
  data: {
    type: "quote.answered" as const,
    path: "/quote/q1",
    workspace: { id: "w1", slug: "w", name: "W" },
  },
  tokens: ["ok-token", "gone-token", "rate-token"],
}

function setup(provider: Partial<PushProvider>) {
  const repo = {
    deleteTokens: vi.fn().mockResolvedValue(1),
    devicesByToken: vi.fn().mockResolvedValue(
      new Map([
        [
          "ok-token",
          { token: "ok-token", id: "d1", userId: "u1", platform: "android" },
        ],
        [
          "gone-token",
          { token: "gone-token", id: "d2", userId: "u1", platform: "ios" },
        ],
      ])
    ),
    recordDeliveries: vi.fn(),
    recordReceipts: vi.fn(),
  }
  const queue = { add: vi.fn() }
  const service = new PushDeliveryService(
    provider as PushProvider,
    repo as never,
    queue as never
  )
  return { service, repo, queue }
}

describe("PushDeliveryService", () => {
  it("sends one message per token, forgets gone tokens and checks receipts later", async () => {
    const send = vi.fn().mockResolvedValue([
      { token: "ok-token", id: "r1" },
      { token: "gone-token", error: "DeviceNotRegistered" },
      { token: "rate-token", error: "MessageRateExceeded" },
    ])
    const { service, repo, queue } = setup({ send })
    await service.send(job)
    expect(send.mock.calls[0]![0]).toHaveLength(3)
    expect(send.mock.calls[0]![0][0]).toMatchObject({
      to: "ok-token",
      title: job.title,
      data: { path: "/quote/q1" },
    })
    expect(repo.deleteTokens).toHaveBeenCalledWith(["gone-token"])
    expect(queue.add).toHaveBeenCalledWith(
      "receipts",
      { tickets: [{ id: "r1", token: "ok-token" }] },
      expect.objectContaining({ delay: RECEIPT_DELAY_MS })
    )
  })

  it("forgets tokens whose receipts say the app is gone", async () => {
    const receipts = vi.fn().mockResolvedValue({
      r1: {},
      r2: { error: "DeviceNotRegistered" },
    })
    const { service, repo } = setup({ receipts })
    await service.checkReceipts([
      { id: "r1", token: "a" },
      { id: "r2", token: "b" },
    ])
    expect(repo.deleteTokens).toHaveBeenCalledWith(["b"])
  })

  it("logs receipts Apple or Google refused, such as missing credentials", async () => {
    const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => {})
    const receipts = vi.fn().mockResolvedValue({
      r1: {},
      r2: {
        error: "InvalidCredentials",
        message: "Unable to retrieve the FCM server key",
      },
    })
    const { service, repo } = setup({ receipts })
    await service.checkReceipts([
      { id: "r1", token: "a" },
      { id: "r2", token: "b" },
    ])
    expect(repo.deleteTokens).toHaveBeenCalledWith([])
    expect(warn).toHaveBeenCalledWith(
      {
        errors: [
          {
            error: "InvalidCredentials",
            message: "Unable to retrieve the FCM server key",
          },
        ],
      },
      "1 push notification(s) weren't delivered"
    )
    warn.mockRestore()
  })

  it("records each push in the delivery log, before forgetting gone tokens", async () => {
    const send = vi.fn().mockResolvedValue([
      { token: "ok-token", id: "r1" },
      { token: "gone-token", error: "DeviceNotRegistered" },
      { token: "rate-token", error: "MessageRateExceeded" },
    ])
    const { service, repo } = setup({ send })
    await service.send({ ...job, broadcastId: "b1", source: "announcement" })
    expect(repo.recordDeliveries).toHaveBeenCalledWith([
      expect.objectContaining({
        deviceId: "d1",
        userId: "u1",
        platform: "android",
        source: "announcement",
        pushType: "quote.answered",
        broadcastId: "b1",
        ticketId: "r1",
        status: "accepted",
        error: null,
      }),
      expect.objectContaining({ deviceId: "d2", status: "gone" }),
      expect.objectContaining({
        deviceId: null,
        status: "refused",
        error: "MessageRateExceeded",
      }),
    ])
    expect(repo.recordDeliveries.mock.invocationCallOrder[0]).toBeLessThan(
      repo.deleteTokens.mock.invocationCallOrder[0]!
    )
  })

  it("records receipts: delivered, failed with Expo's reason, or gone", async () => {
    const receipts = vi.fn().mockResolvedValue({
      r1: {},
      r2: { error: "InvalidCredentials", message: "No FCM key" },
      r3: { error: "DeviceNotRegistered" },
    })
    const { service, repo } = setup({ receipts })
    await service.checkReceipts([
      { id: "r1", token: "a" },
      { id: "r2", token: "b" },
      { id: "r3", token: "c" },
      { id: "r4", token: "d" },
    ])
    expect(repo.recordReceipts).toHaveBeenCalledWith([
      expect.objectContaining({ ticketId: "r1", status: "delivered" }),
      expect.objectContaining({
        ticketId: "r2",
        status: "failed",
        error: "InvalidCredentials",
        message: "No FCM key",
      }),
      expect.objectContaining({ ticketId: "r3", status: "gone" }),
    ])
  })

  it("never lets the log stop a push", async () => {
    const send = vi.fn().mockResolvedValue([{ token: "ok-token", id: "r1" }])
    const { service, repo, queue } = setup({ send })
    repo.recordDeliveries.mockRejectedValue(new Error("db down"))
    await service.send(job)
    expect(queue.add).toHaveBeenCalledWith(
      "receipts",
      expect.anything(),
      expect.anything()
    )
  })
})
