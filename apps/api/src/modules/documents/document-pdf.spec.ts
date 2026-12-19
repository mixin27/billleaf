import { describe, expect, it } from "vitest"

import {
  displayAddress,
  parseRichText,
  renderDocumentPdf,
  scriptRuns,
  splitDescription,
} from "./document-pdf.js"
import { addressLines } from "./party-snapshot.js"

const base = {
  title: "Quote",
  number: "Q-0001",
  meta: [{ label: "Issued", value: "Nov 15, 2026" }],
  issuer: { name: "Studio", addressLines: [] },
  recipient: { name: "Acme", addressLines: [] },
  currency: "USD",
  locale: "en-US",
  subtotal: 100,
  taxTotal: 0,
  total: 100,
}
const line = (description: string) => ({
  description,
  quantity: 1,
  unitPrice: 100,
  taxRateBps: 0,
  amount: 100,
})
const pageCount = (pdf: Buffer) =>
  pdf.toString("latin1").match(/\/Type \/Page\b/g)?.length ?? 0

describe("splitDescription", () => {
  it("takes the first line as the name and drops a lone leading dash", () => {
    expect(splitDescription("Android deployment\n- Sign and upload")).toEqual({
      name: "Android deployment",
      details: ["Sign and upload"],
    })
    expect(splitDescription("Design")).toEqual({ name: "Design", details: [] })
  })

  it("turns several dash lines into bullets", () => {
    expect(splitDescription("Setup\n- Accounts\n* Signing\nNotes")).toEqual({
      name: "Setup",
      details: ["• Accounts", "• Signing", "Notes"],
    })
  })
})

describe("parseRichText", () => {
  it("finds headings above bullets and groups by blank lines", () => {
    expect(
      parseRichText(
        "1. Payment Terms\n- 50% up front.\n- 50% on delivery.\n\nThanks for your business.\nSee you soon."
      )
    ).toEqual([
      [
        { kind: "heading", text: "1. Payment Terms" },
        { kind: "bullet", text: "50% up front." },
        { kind: "bullet", text: "50% on delivery." },
      ],
      [
        { kind: "text", text: "Thanks for your business." },
        { kind: "text", text: "See you soon." },
      ],
    ])
  })

  it("keeps a sentence above a list as text, and a heading starts a new group", () => {
    expect(parseRichText("Please note.\n- One\nNot included\n- Two")).toEqual([
      [
        { kind: "text", text: "Please note." },
        { kind: "bullet", text: "One" },
      ],
      [
        { kind: "heading", text: "Not included" },
        { kind: "bullet", text: "Two" },
      ],
    ])
  })
})

describe("addresses", () => {
  it("puts a comma between city and state, not before the postcode", () => {
    const a = {
      addressLine1: null,
      addressLine2: null,
      postalCode: "11021",
      country: "MM",
    }
    expect(addressLines({ ...a, city: "Mingaladon", state: "Yangon" })).toEqual(
      ["Mingaladon, Yangon 11021", "MM"]
    )
    expect(addressLines({ ...a, city: "Singapore", state: null })).toEqual([
      "Singapore 11021",
      "MM",
    ])
  })

  it("prints a trailing country code as the country's name", () => {
    expect(displayAddress(["Yangon", "MM"], "en-US")).toEqual([
      "Yangon",
      "Myanmar",
    ])
    expect(displayAddress(["Bangkok", "TH"], "en-US")).toEqual([
      "Bangkok",
      "Thailand",
    ])
    expect(displayAddress(["UK office"], "en-US")).toEqual(["UK office"])
  })
})

describe("scriptRuns", () => {
  it("splits mixed text by script, keeping neutral characters in the current run", () => {
    expect(scriptRuns("Invoice INV-0001")).toEqual([
      { script: "base", text: "Invoice INV-0001" },
    ])
    expect(scriptRuns("Design — ဒီဇိုင်း (v2)")).toEqual([
      { script: "base", text: "Design — " },
      { script: "myanmar", text: "ဒီဇိုင်း (" },
      { script: "base", text: "v2)" },
    ])
    expect(scriptRuns("ออกแบบ logo").map((r) => r.script)).toEqual([
      "thai",
      "base",
    ])
    expect(scriptRuns("Tư vấn — Русский")).toEqual([
      { script: "base", text: "Tư vấn — Русский" },
    ])
  })
})

describe("renderDocumentPdf", () => {
  it("embeds Unicode fonts and survives a corrupt logo", async () => {
    const pdf = await renderDocumentPdf({
      title: "Invoice",
      number: "INV-0001",
      meta: [{ label: "Issued", value: "Nov 15, 2026" }],
      issuer: { name: "Studio", addressLines: [] },
      recipient: { name: "ရွှေမြန်မာ ကုမ္ပဏီ", addressLines: ["กรุงเทพฯ"] },
      currency: "USD",
      locale: "en-US",
      lines: [
        {
          description: "Work",
          quantity: 1,
          unitPrice: 100,
          taxRateBps: 0,
          amount: 100,
        },
      ],
      subtotal: 100,
      taxTotal: 0,
      total: 100,
      logo: Buffer.from("not an image"),
    })
    const text = pdf.toString("latin1")
    expect(text.startsWith("%PDF")).toBe(true)
    expect(text).toContain("NotoSans")
    expect(text).toContain("NotoSansMyanmar")
    expect(text).toContain("NotoSansThai")
  })
})

describe("renderDocumentPdf layout", () => {
  it("runs long notes and terms onto more pages without blank ones", async () => {
    const terms = Array.from(
      { length: 12 },
      (_, i) =>
        `${i + 1}. Clause\n- ${"A long term that wraps across the line. ".repeat(4)}\n- Another point.`
    ).join("\n\n")
    const pdf = await renderDocumentPdf({
      ...base,
      lines: Array.from({ length: 14 }, (_, i) => line(`Item ${i}\n- Detail`)),
      notes: "Not included\n- Hosting\n- Domains",
      terms,
      footer: "Studio · studio.example",
    })
    const pages = pageCount(pdf)
    expect(pages).toBeGreaterThanOrEqual(2)
    expect(pages).toBeLessThanOrEqual(4)
  })

  it("fits a short quote with an online box on one page", async () => {
    const pdf = await renderDocumentPdf({
      ...base,
      lines: [line("Design\n- Two rounds")],
      deposit: { label: "Deposit due on acceptance", amount: 50 },
      online: {
        title: "Accept online",
        text: "Review and accept this quote in your client portal.",
        url: "https://example.com/portal/studio/quotes/1",
      },
      stamp: "DRAFT",
    })
    expect(pageCount(pdf)).toBe(1)
  })
})
