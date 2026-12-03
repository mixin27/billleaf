import { describe, expect, it } from "vitest"

import {
  maskEmail,
  unsubscribeToken,
  verifyUnsubscribeToken,
} from "./unsubscribe-token.js"

const SECRET = "a-secret-that-is-long-enough-for-tests"
const ID = "0190f4d2-8a6e-7c3b-9d1e-2f3a4b5c6d7e"

describe("unsubscribe tokens", () => {
  it("round-trips a user id", () => {
    expect(verifyUnsubscribeToken(SECRET, unsubscribeToken(SECRET, ID))).toBe(
      ID
    )
  })

  it("refuses tampered, foreign and malformed tokens", () => {
    const token = unsubscribeToken(SECRET, ID)
    const other = ID.replace(/e$/, "f")
    expect(
      verifyUnsubscribeToken(SECRET, `${other}${token.slice(ID.length)}`)
    ).toBeNull()
    expect(verifyUnsubscribeToken("another-secret", token)).toBeNull()
    expect(verifyUnsubscribeToken(SECRET, "no-dot")).toBeNull()
    expect(verifyUnsubscribeToken(SECRET, `${ID}.short`)).toBeNull()
  })

  it("hides most of the address", () => {
    expect(maskEmail("aye@example.com")).toBe("a***@example.com")
  })
})
