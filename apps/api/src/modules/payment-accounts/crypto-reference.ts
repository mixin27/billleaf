import { BadRequestException } from "@nestjs/common"
import {
  CRYPTO_NETWORKS,
  cryptoNetworkSchema,
  isCryptoTxHash,
} from "@workspace/contracts"

/**
 * A payment to a crypto wallet must come with its transaction hash, in the
 * wallet network's format, so whoever confirms it can look it up on a block
 * explorer (ADR-0027). Returns the cleaned hash.
 */
export function cryptoReference(
  account: { kind: string; network: string | null },
  reference: string | null | undefined
): string | null | undefined {
  if (account.kind !== "crypto") return reference
  const network = cryptoNetworkSchema.safeParse(account.network)
  const hash = reference?.trim()
  if (!hash)
    throw new BadRequestException({
      message: "Add the transaction hash (TxID) of your payment",
      code: "tx_hash_required",
    })
  if (network.success && !isCryptoTxHash(network.data, hash))
    throw new BadRequestException({
      message: `That doesn't look like a ${CRYPTO_NETWORKS[network.data].label} transaction hash`,
      code: "tx_hash_invalid",
    })
  return hash
}
