import type { CashbookEntry } from "@workspace/contracts"
import { describe, expect, it } from "vitest"

import {
  addEntry,
  type EntryPages,
  removeEntry,
  replaceEntry,
} from "./cashbook-optimistic"

const entry = (
  id: string,
  type: "in" | "out",
  amount: number,
  entryDate: string,
  entryTime: string,
  balance: number
): CashbookEntry => ({
  id,
  bookId: "b",
  type,
  amount,
  entryDate,
  entryTime,
  remark: null,
  contactName: null,
  categoryId: null,
  categoryName: null,
  modeId: null,
  modeName: null,
  balance,
  createdBy: null,
  editable: true,
  edited: false,
  attachments: [],
  createdAt: "2026-11-30T00:00:00.000Z",
  updatedAt: "2026-11-30T00:00:00.000Z",
})

/** Two pages, newest first: +100 (bal 150), −50 (bal 50) | +100 (bal 100). */
const data = (): EntryPages => ({
  pageParams: [1, 2],
  pages: [
    {
      items: [
        entry("c", "in", 100, "2026-11-03", "10:00", 150),
        entry("b", "out", 50, "2026-11-02", "10:00", 50),
      ],
      total: 3,
      page: 1,
      pageSize: 2,
      totals: { totalIn: 200, totalOut: 50, net: 150 },
    },
    {
      items: [entry("a", "in", 100, "2026-11-01", "10:00", 100)],
      total: 3,
      page: 2,
      pageSize: 2,
      totals: { totalIn: 200, totalOut: 50, net: 150 },
    },
  ],
})

const rows = (d: EntryPages) =>
  d.pages.flatMap((p) => p.items).map((e) => [e.id, e.balance])

describe("addEntry", () => {
  it("puts a new latest entry on top with the new balance", () => {
    const d = addEntry(data(), entry("n", "in", 30, "2026-11-04", "09:00", 0))
    expect(rows(d)).toEqual([
      ["n", 180],
      ["c", 150],
      ["b", 50],
      ["a", 100],
    ])
    expect(d.pages[0]!.total).toBe(4)
    expect(d.pages[0]!.totals).toEqual({ totalIn: 230, totalOut: 50, net: 180 })
  })

  it("places a back-dated entry by date and moves newer balances", () => {
    const d = addEntry(data(), entry("n", "out", 20, "2026-11-02", "09:00", 0))
    expect(rows(d)).toEqual([
      ["c", 130],
      ["b", 30],
      ["n", 80],
      ["a", 100],
    ])
  })

  it("goes above an entry at the same minute (it's the latest added)", () => {
    const d = addEntry(data(), entry("n", "in", 1, "2026-11-03", "10:00", 0))
    expect(rows(d)[0]).toEqual(["n", 151])
  })

  it("adds to an empty list", () => {
    const empty: EntryPages = {
      pageParams: [1],
      pages: [
        {
          items: [],
          total: 0,
          page: 1,
          pageSize: 50,
          totals: { totalIn: 0, totalOut: 0, net: 0 },
        },
      ],
    }
    const d = addEntry(empty, entry("n", "out", 5, "2026-11-04", "09:00", 0))
    expect(rows(d)).toEqual([["n", -5]])
    expect(d.pages[0]!.totals.net).toBe(-5)
  })
})

describe("replaceEntry", () => {
  it("changes the amount and the balances from that entry up", () => {
    const d = replaceEntry(data(), "b", (e) => ({ ...e, amount: 80 }))
    expect(rows(d)).toEqual([
      ["c", 120],
      ["b", 20],
      ["a", 100],
    ])
    expect(d.pages[0]!.totals).toEqual({ totalIn: 200, totalOut: 80, net: 120 })
  })

  it("handles switching in to out", () => {
    const d = replaceEntry(data(), "a", (e) => ({ ...e, type: "out" }))
    expect(rows(d)).toEqual([
      ["c", -50],
      ["b", -150],
      ["a", -100],
    ])
    expect(d.pages[0]!.totals).toEqual({
      totalIn: 100,
      totalOut: 150,
      net: -50,
    })
  })
})

describe("removeEntry", () => {
  it("drops the entry and its effect on newer balances", () => {
    const d = removeEntry(data(), "b")
    expect(rows(d)).toEqual([
      ["c", 200],
      ["a", 100],
    ])
    expect(d.pages[0]!.total).toBe(2)
    expect(d.pages[0]!.totals).toEqual({ totalIn: 200, totalOut: 0, net: 200 })
  })

  it("ignores an entry that isn't loaded", () => {
    expect(removeEntry(data(), "zzz")).toEqual(data())
  })
})
