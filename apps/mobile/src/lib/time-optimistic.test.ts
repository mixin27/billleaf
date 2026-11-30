import type { TimeEntry, TimeEntryList } from "@workspace/contracts"
import { describe, expect, it } from "vitest"

import { dropEntry, listIncludes, putEntry, stopped } from "./time-optimistic"

const entry = (over: Partial<TimeEntry>): TimeEntry => ({
  id: "x",
  projectId: null,
  projectName: null,
  clientName: null,
  taskId: null,
  taskTitle: null,
  memberId: "m1",
  memberName: "Me",
  description: null,
  entryDate: "2026-11-30",
  startedAt: "2026-11-30T09:00:00.000Z",
  endedAt: "2026-11-30T10:00:00.000Z",
  durationSeconds: 3600,
  hasTimes: true,
  billable: true,
  tags: [],
  invoiceId: null,
  invoiceNumber: null,
  isRunning: false,
  isMine: true,
  approvalLocked: false,
  periodLocked: false,
  updatedAt: "2026-11-30T10:00:00.000Z",
  ...over,
})

const week = { from: "2026-11-30", to: "2026-12-06", memberId: "me" as const }

const list = (): TimeEntryList => ({
  items: [
    entry({ id: "b", startedAt: "2026-11-30T11:00:00.000Z" }),
    entry({ id: "a", billable: false, durationSeconds: 1800 }),
  ],
  totalSeconds: 5400,
  billableSeconds: 3600,
})

describe("listIncludes", () => {
  it("follows the list's dates and filters", () => {
    expect(listIncludes(week, entry({}))).toBe(true)
    expect(listIncludes(week, entry({ entryDate: "2026-11-29" }))).toBe(false)
    expect(listIncludes({ ...week, projectId: "p" }, entry({}))).toBe(false)
    expect(listIncludes({ ...week, billable: "false" }, entry({}))).toBe(false)
    expect(listIncludes({ ...week, memberId: "m2" }, entry({}))).toBe(false)
  })
})

describe("putEntry", () => {
  it("adds a new entry in order and counts it", () => {
    const l = putEntry(
      list(),
      week,
      entry({ id: "n", startedAt: "2026-11-30T12:00:00.000Z" })
    )
    expect(l.items.map((e) => e.id)).toEqual(["n", "b", "a"])
    expect(l.totalSeconds).toBe(9000)
    expect(l.billableSeconds).toBe(7200)
  })

  it("leaves a running timer out of the totals", () => {
    const l = putEntry(
      list(),
      week,
      entry({ id: "r", durationSeconds: null, endedAt: null, isRunning: true })
    )
    expect(l.items).toHaveLength(3)
    expect(l.totalSeconds).toBe(5400)
  })

  it("replaces a changed entry, or drops it when it no longer fits", () => {
    const changed = putEntry(
      list(),
      week,
      entry({ id: "a", durationSeconds: 60 })
    )
    expect(changed.items).toHaveLength(2)
    expect(changed.totalSeconds).toBe(3660)
    const moved = putEntry(
      list(),
      week,
      entry({ id: "a", entryDate: "2026-12-10" })
    )
    expect(moved.items.map((e) => e.id)).toEqual(["b"])
  })
})

describe("dropEntry", () => {
  it("removes it from the list and the totals", () => {
    const l = dropEntry(list(), "b")
    expect(l.items.map((e) => e.id)).toEqual(["a"])
    expect(l.totalSeconds).toBe(1800)
    expect(l.billableSeconds).toBe(0)
  })
})

describe("stopped", () => {
  it("ends a running timer with its duration, never before it started", () => {
    const run = entry({ endedAt: null, durationSeconds: null, isRunning: true })
    const s = stopped(run, new Date("2026-11-30T09:20:00.000Z"))
    expect(s).toMatchObject({ isRunning: false, durationSeconds: 1200 })
    expect(
      stopped(run, new Date("2026-11-30T08:00:00.000Z")).durationSeconds
    ).toBe(1)
  })
})
