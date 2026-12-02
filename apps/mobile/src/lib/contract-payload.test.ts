import { describe, expect, it } from "vitest"

import type { ContractDraft } from "@/stores/contract-draft"

import { contractPayload, insertAt } from "./contract-payload"

const draft = (over: Partial<ContractDraft> = {}): ContractDraft => ({
  id: null,
  clientId: "c1",
  clientName: "Corner Cafe",
  title: " Services ",
  effectiveDate: "2026-12-01",
  endDate: "",
  quoteId: null,
  projectId: null,
  body: "Between {{business.name}} and {{client.name}}.",
  dirty: true,
  ...over,
})

describe("insertAt", () => {
  it("inserts at the cursor and moves it past the field", () => {
    expect(
      insertAt("Hello !", { start: 6, end: 6 }, "{{client.name}}")
    ).toEqual({ text: "Hello {{client.name}}!", cursor: 21 })
  })
  it("replaces a selection", () => {
    expect(
      insertAt("Dear X,", { start: 5, end: 6 }, "{{client.name}}").text
    ).toBe("Dear {{client.name}},")
  })
  it("clamps a stale selection to the end", () => {
    expect(insertAt("Hi", { start: 9, end: 9 }, "!").text).toBe("Hi!")
  })
})

describe("contractPayload", () => {
  it("trims and turns empty dates into null", () => {
    expect(contractPayload(draft())).toEqual({
      ok: true,
      clientId: "c1",
      body: {
        title: "Services",
        body: "Between {{business.name}} and {{client.name}}.",
        quoteId: null,
        projectId: null,
        effectiveDate: "2026-12-01",
        endDate: null,
      },
    })
  })
  it("says what's missing", () => {
    expect(contractPayload(draft({ clientId: null }))).toMatchObject({
      problem: "Pick a client",
    })
    expect(contractPayload(draft({ title: " " }))).toMatchObject({ ok: false })
    expect(contractPayload(draft({ body: "" }))).toMatchObject({ ok: false })
    expect(contractPayload(draft({ endDate: "2026-11-01" }))).toMatchObject({
      problem: "The end date is before the start date",
    })
  })
})
