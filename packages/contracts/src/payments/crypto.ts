import { z } from "zod"

/**
 * Crypto wallets as a payment method (ADR-0027): the payer sends coins to
 * an address and gives the transaction hash; a person checks it on a block
 * explorer and confirms. No custody, no automatic on-chain checks. Prices
 * and invoices stay in ordinary currencies.
 */
export const CRYPTO_NETWORKS = {
  tron: {
    label: "TRON (TRC20)",
    address: /^T[1-9A-HJ-NP-Za-km-z]{33}$/,
    tx: /^[0-9a-fA-F]{64}$/,
    explorer: (h: string) => `https://tronscan.org/#/transaction/${h}`,
  },
  ethereum: {
    label: "Ethereum (ERC20)",
    address: /^0x[0-9a-fA-F]{40}$/,
    tx: /^0x[0-9a-fA-F]{64}$/,
    explorer: (h: string) => `https://etherscan.io/tx/${h}`,
  },
  bsc: {
    label: "BNB Smart Chain (BEP20)",
    address: /^0x[0-9a-fA-F]{40}$/,
    tx: /^0x[0-9a-fA-F]{64}$/,
    explorer: (h: string) => `https://bscscan.com/tx/${h}`,
  },
  polygon: {
    label: "Polygon",
    address: /^0x[0-9a-fA-F]{40}$/,
    tx: /^0x[0-9a-fA-F]{64}$/,
    explorer: (h: string) => `https://polygonscan.com/tx/${h}`,
  },
  solana: {
    label: "Solana",
    address: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/,
    tx: /^[1-9A-HJ-NP-Za-km-z]{64,90}$/,
    explorer: (h: string) => `https://solscan.io/tx/${h}`,
  },
  bitcoin: {
    label: "Bitcoin",
    address: /^(bc1[02-9ac-hj-np-z]{11,71}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/,
    tx: /^[0-9a-fA-F]{64}$/,
    explorer: (h: string) => `https://mempool.space/tx/${h}`,
  },
  other: {
    label: "Other network",
    address: /^\S{10,120}$/,
    tx: /^\S{10,200}$/,
    explorer: null as ((h: string) => string) | null,
  },
} as const

export const cryptoNetworkSchema = z.enum([
  "tron",
  "ethereum",
  "bsc",
  "polygon",
  "solana",
  "bitcoin",
  "other",
])
export type CryptoNetwork = z.infer<typeof cryptoNetworkSchema>

/** Coin or token code: USDT, USDC, BTC, ETH… */
export const cryptoAssetSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{2,10}$/, "Like USDT or BTC")

/** Coins pegged 1:1 to the US dollar. */
export const STABLECOINS = ["USDT", "USDC", "DAI", "FDUSD", "PYUSD"] as const

export function isCryptoAddress(network: CryptoNetwork, address: string) {
  return CRYPTO_NETWORKS[network].address.test(address.trim())
}

export function isCryptoTxHash(network: CryptoNetwork, hash: string) {
  return CRYPTO_NETWORKS[network].tx.test(hash.trim())
}

/** Where to check a transaction, or null for "other" networks. */
export function cryptoExplorerUrl(network: CryptoNetwork, hash: string) {
  const make = CRYPTO_NETWORKS[network].explorer
  return make ? make(encodeURIComponent(hash.trim())) : null
}

/** "1 USDT ≈ 1 USD" for a stablecoin paying a USD amount, else null. */
export function stablecoinHint(asset: string | null, currency: string) {
  if (!asset || currency !== "USD") return null
  return (STABLECOINS as readonly string[]).includes(asset)
    ? `1 ${asset} ≈ 1 USD`
    : null
}
