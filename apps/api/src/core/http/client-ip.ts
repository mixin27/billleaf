/**
 * Hops between a visitor and the API that may add to `X-Forwarded-For`:
 * Cloudflare's edge, then Traefik and Docker on private networks. The
 * client IP is the right-most forwarded address that isn't one of these,
 * so a client can't pick its own IP by sending the header itself (which
 * `trustProxy: true` allowed: it takes the left-most entry).
 *
 * Fastify resolves `req.ip` with this list (audit log, portal signing
 * evidence, rate limits) and hands it to Better Auth in `CLIENT_IP_HEADER`
 * (sessions, sign-in rate limits), so both always agree.
 *
 * Cloudflare's ranges: https://www.cloudflare.com/ips/ (checked 2026-11-29).
 */
export const CLOUDFLARE_RANGES = [
  "173.245.48.0/20",
  "103.21.244.0/22",
  "103.22.200.0/22",
  "103.31.4.0/22",
  "141.101.64.0/18",
  "108.162.192.0/18",
  "190.93.240.0/20",
  "188.114.96.0/20",
  "197.234.240.0/22",
  "198.41.128.0/17",
  "162.158.0.0/15",
  "104.16.0.0/13",
  "104.24.0.0/14",
  "172.64.0.0/13",
  "131.0.72.0/22",
  "2400:cb00::/32",
  "2606:4700::/32",
  "2803:f800::/32",
  "2405:b500::/32",
  "2405:8100::/32",
  "2a06:98c0::/29",
  "2c0f:f248::/32",
] as const

/** Loopback and private networks (Docker, Traefik, a local proxy). */
export const PRIVATE_RANGES = [
  "127.0.0.0/8",
  "10.0.0.0/8",
  "172.16.0.0/12",
  "192.168.0.0/16",
  "::1/128",
  "fc00::/7",
] as const

export const TRUSTED_PROXIES: string[] = [
  ...PRIVATE_RANGES,
  ...CLOUDFLARE_RANGES,
]

/**
 * Set on every request from `req.ip`, replacing anything the client sent,
 * and the only header Better Auth reads an IP from.
 */
export const CLIENT_IP_HEADER = "x-billleaf-client-ip"

type HeadersHolder = { ip: string; headers: Record<string, unknown> }

/** Fastify `onRequest` hook: pass the resolved client IP on to Better Auth. */
export function setClientIpHeader(req: HeadersHolder) {
  req.headers[CLIENT_IP_HEADER] = req.ip
}
