import { describe, expect, it } from "vitest"

import { sseParser } from "./sse"

describe("sseParser", () => {
  it("returns each message's data and skips comments", () => {
    const feed = sseParser()
    expect(feed("retry: 5000\n: connected\n\n")).toEqual([])
    expect(feed('data: {"a":1}\n\n: ping\n\ndata: {"b":2}\n\n')).toEqual([
      '{"a":1}',
      '{"b":2}',
    ])
  })

  it("joins messages split across chunks", () => {
    const feed = sseParser()
    expect(feed('data: {"ty')).toEqual([])
    expect(feed('pe":"timer"}\n')).toEqual([])
    expect(feed("\n")).toEqual(['{"type":"timer"}'])
  })

  it("handles CRLF and multi-line data", () => {
    const feed = sseParser()
    expect(feed("data: one\r\ndata: two\r\n\r\n")).toEqual(["one\ntwo"])
  })
})
