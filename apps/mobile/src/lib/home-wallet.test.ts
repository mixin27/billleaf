import { describe, expect, it } from "vitest"

import { durationRange } from "./cashbook"
import { walletBooks, walletPages, walletRange } from "./home-wallet"

const books = [
  { id: "salary", currency: "MMK", balance: 500 },
  { id: "personal", currency: "MMK", balance: 300 },
  { id: "usd", currency: "USD", balance: 40 },
]

describe("walletRange", () => {
  it("starts this week on Monday and ends today", () => {
    // 2026-12-02 is a Wednesday.
    expect(walletRange("this_week", "2026-12-02")).toEqual({
      from: "2026-11-30",
      to: "2026-12-02",
    })
    expect(durationRange("this_week", "2026-11-30")).toEqual({
      from: "2026-11-30",
      to: "2026-11-30",
    })
  })

  it("covers last month whole", () => {
    expect(walletRange("last_month", "2026-03-15")).toEqual({
      from: "2026-02-01",
      to: "2026-02-28",
    })
  })
})

describe("walletBooks", () => {
  it("leaves out the books you don't count in All", () => {
    const r = walletBooks(books, null, ["salary"])
    expect(r.books.map((b) => b.id)).toEqual(["personal", "usd"])
    expect(r.left).toBe(1)
    expect(r.single).toBeNull()
  })

  it("shows a left-out book when you pick it", () => {
    const r = walletBooks(books, "salary", ["salary"])
    expect(r.books.map((b) => b.id)).toEqual(["salary"])
    expect(r.single?.id).toBe("salary")
    expect(r.left).toBe(0)
  })

  it("falls back to All when the picked book is gone", () => {
    const r = walletBooks(books, "deleted", [])
    expect(r.books).toHaveLength(3)
    expect(r.single).toBeNull()
  })
})

describe("walletPages", () => {
  it("sums each currency, most books first", () => {
    const reports = new Map([
      ["salary", { totalIn: 100, totalOut: 0, closingBalance: 500 }],
      ["personal", { totalIn: 100, totalOut: 30, closingBalance: 300 }],
      ["usd", { totalIn: 0, totalOut: 5, closingBalance: 40 }],
    ])
    const pages = walletPages(books, reports)
    expect(pages.map((p) => p.currency)).toEqual(["MMK", "USD"])
    expect(pages[0]).toMatchObject({
      count: 2,
      balance: 800,
      totalIn: 200,
      totalOut: 30,
      closing: 800,
    })
  })

  it("holds a currency's totals until all its books report", () => {
    const reports = new Map([
      ["salary", { totalIn: 100, totalOut: 0, closingBalance: 500 }],
    ])
    const [mmk] = walletPages(books.slice(0, 2), reports)
    expect(mmk!.balance).toBe(800)
    expect(mmk!.totalIn).toBeUndefined()
  })
})
