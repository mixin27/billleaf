import { describe, expect, it } from "vitest"

declare global {
  interface ImportMeta {
    glob: (
      patterns: string[],
      options: { query: "?raw"; import: "default"; eager: true }
    ) => Record<string, string>
  }
}

/**
 * Hermes, the app's JavaScript engine, only has Intl.DateTimeFormat,
 * NumberFormat and Collator. The others work in these tests (Node) but
 * throw on the phone: RelativeTimeFormat crashed the notifications screen
 * in 1.0.2 and 1.0.3.
 */
const MISSING = [
  "RelativeTimeFormat",
  "ListFormat",
  "PluralRules",
  "DisplayNames",
  "Segmenter",
]

const sources = import.meta.glob(
  ["../**/*.{ts,tsx}", "!../**/*.test.{ts,tsx}"],
  {
    query: "?raw",
    import: "default",
    eager: true,
  }
)

describe("Intl on Hermes", () => {
  it("reads the app's source", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50)
  })

  it("the app uses no Intl API that Hermes doesn't have", () => {
    const hits = Object.entries(sources).flatMap(([file, code]) =>
      MISSING.filter((api) =>
        new RegExp(`Intl\\s*\\.\\s*${api}\\b`).test(code)
      ).map((api) => `${file}: Intl.${api}`)
    )
    expect(hits).toEqual([])
  })
})
