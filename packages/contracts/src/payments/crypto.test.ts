import { describe, expect, it } from "vitest"

import {
  cryptoExplorerUrl,
  isCryptoAddress,
  isCryptoTxHash,
  stablecoinHint,
} from "./crypto.js"

describe("crypto addresses and hashes", () => {
  it("checks addresses per network", () => {
    expect(isCryptoAddress("tron", "TQ4xRn4fJ5Q3gT9qHnTGqgWwL3bQf1b2cD")).toBe(
      true
    )
    expect(
      isCryptoAddress("tron", "0x52908400098527886E0F7030069857D2E4169EE7")
    ).toBe(false)
    expect(
      isCryptoAddress("ethereum", "0x52908400098527886E0F7030069857D2E4169EE7")
    ).toBe(true)
    expect(
      isCryptoAddress("bitcoin", "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq")
    ).toBe(true)
    expect(isCryptoAddress("bitcoin", "hello")).toBe(false)
  })

  it("checks transaction hashes per network", () => {
    const hex = "a".repeat(64)
    expect(isCryptoTxHash("tron", hex)).toBe(true)
    expect(isCryptoTxHash("ethereum", hex)).toBe(false)
    expect(isCryptoTxHash("ethereum", `0x${hex}`)).toBe(true)
  })

  it("links to a block explorer", () => {
    expect(cryptoExplorerUrl("tron", "abc")).toBe(
      "https://tronscan.org/#/transaction/abc"
    )
    expect(cryptoExplorerUrl("other", "abc")).toBeNull()
  })

  it("hints the stablecoin rate only for USD", () => {
    expect(stablecoinHint("USDT", "USD")).toBe("1 USDT ≈ 1 USD")
    expect(stablecoinHint("BTC", "USD")).toBeNull()
    expect(stablecoinHint("USDT", "MMK")).toBeNull()
  })
})
