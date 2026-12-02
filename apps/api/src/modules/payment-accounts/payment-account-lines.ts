import {
  CRYPTO_NETWORKS,
  type CryptoNetwork,
  stablecoinHint,
} from "@workspace/contracts"

/** Text lines describing a payment account (invoice PDF and email). */
export function paymentAccountLines(
  a: {
    kind: "bank" | "mobile_wallet" | "crypto" | "other"
    accountName: string | null
    accountNumber: string | null
    instructions: string | null
    asset?: string | null
    network?: string | null
  },
  /** The invoice's currency, for a crypto wallet's "send the equivalent". */
  currency?: string
): string[] {
  const lines: string[] = []
  if (a.kind === "crypto") {
    const network =
      a.network && a.network in CRYPTO_NETWORKS
        ? CRYPTO_NETWORKS[a.network as CryptoNetwork].label
        : null
    if (a.asset)
      lines.push(
        `Send the equivalent in ${a.asset}${network ? ` on ${network}` : ""}${
          currency ? ` (amount due in ${currency})` : ""
        }`
      )
    const hint = currency ? stablecoinHint(a.asset ?? null, currency) : null
    if (hint) lines.push(hint)
    if (a.accountNumber) lines.push(`Address: ${a.accountNumber}`)
    if (a.instructions)
      lines.push(...a.instructions.split(/\r?\n/).filter(Boolean))
    return lines
  }
  if (a.accountName) lines.push(`Name: ${a.accountName}`)
  if (a.accountNumber)
    lines.push(
      `${a.kind === "mobile_wallet" ? "Number" : "Account"}: ${a.accountNumber}`
    )
  if (a.instructions)
    lines.push(...a.instructions.split(/\r?\n/).filter(Boolean))
  return lines
}
