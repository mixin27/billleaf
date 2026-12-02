import { describe, expect, it } from "vitest"

import { cryptoReference } from "./crypto-reference.js"
import { paymentAccountLines } from "./payment-account-lines.js"

const tron = { kind: "crypto", network: "tron" }

describe("cryptoReference", () => {
  it("leaves other payment methods alone", () => {
    expect(cryptoReference({ kind: "bank", network: null }, undefined)).toBe(
      undefined
    )
    expect(cryptoReference({ kind: "mobile_wallet", network: null }, "X")).toBe(
      "X"
    )
  })

  it("needs a transaction hash in the network's format", () => {
    expect(() => cryptoReference(tron, undefined)).toThrow(/transaction hash/)
    expect(() => cryptoReference(tron, "0xnope")).toThrow(/TRON/)
    expect(cryptoReference(tron, ` ${"ab".repeat(32)} `)).toBe("ab".repeat(32))
  })
})

describe("paymentAccountLines for a crypto wallet", () => {
  it("says what to send, where, and the stablecoin rate", () => {
    expect(
      paymentAccountLines(
        {
          kind: "crypto",
          accountName: null,
          accountNumber: "TQ4xRn4fJ5Q3gT9qHnTGqgWwL3bQf1b2cD",
          instructions: null,
          asset: "USDT",
          network: "tron",
        },
        "USD"
      )
    ).toEqual([
      "Send the equivalent in USDT on TRON (TRC20) (amount due in USD)",
      "1 USDT ≈ 1 USD",
      "Address: TQ4xRn4fJ5Q3gT9qHnTGqgWwL3bQf1b2cD",
    ])
  })
})
