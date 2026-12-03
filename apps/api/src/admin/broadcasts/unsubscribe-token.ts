import { createHmac, timingSafeEqual } from "node:crypto"

/**
 * Unsubscribe links carry `<userId>.<signature>`: an HMAC of the user id,
 * keyed with the auth secret, so no token table is needed and links never
 * expire (RFC 8058 expects them to keep working).
 */
const sign = (secret: string, userId: string) =>
  createHmac("sha256", secret)
    .update(`unsubscribe:marketing:${userId}`)
    .digest("base64url")
    .slice(0, 32)

export function unsubscribeToken(secret: string, userId: string): string {
  return `${userId}.${sign(secret, userId)}`
}

/** The user id, or null when the token isn't one we signed. */
export function verifyUnsubscribeToken(
  secret: string,
  token: string
): string | null {
  const dot = token.lastIndexOf(".")
  if (dot <= 0) return null
  const userId = token.slice(0, dot)
  const given = Buffer.from(token.slice(dot + 1))
  const expected = Buffer.from(sign(secret, userId))
  return given.length === expected.length && timingSafeEqual(given, expected)
    ? userId
    : null
}

/** a***@example.com */
export function maskEmail(email: string): string {
  const [local = "", domain = ""] = email.split("@")
  return `${local.slice(0, 1)}***@${domain}`
}
