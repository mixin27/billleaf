import Fastify from "fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import {
  CLIENT_IP_HEADER,
  setClientIpHeader,
  TRUSTED_PROXIES,
} from "./client-ip.js"

// The same wiring as bootstrap.ts: what req.ip resolves to, and what Better
// Auth then reads from CLIENT_IP_HEADER.
const app = Fastify({ trustProxy: TRUSTED_PROXIES })
app.addHook("onRequest", (req, _reply, done) => {
  setClientIpHeader(req)
  done()
})
app.get("/ip", (req) => ({ ip: req.ip, header: req.headers[CLIENT_IP_HEADER] }))

beforeAll(() => app.ready())
afterAll(() => app.close())

async function ipFor(remoteAddress: string, headers: Record<string, string>) {
  const res = await app.inject({ url: "/ip", remoteAddress, headers })
  return res.json<{ ip: string; header: string }>()
}

const TRAEFIK = "172.20.0.3"
const CLOUDFLARE = "104.16.1.1"

describe("client IP", () => {
  it("is the visitor behind Cloudflare and Traefik", async () => {
    const r = await ipFor(TRAEFIK, {
      "x-forwarded-for": `198.51.100.7, ${CLOUDFLARE}`,
    })
    expect(r).toEqual({ ip: "198.51.100.7", header: "198.51.100.7" })
  })

  it("is the address Cloudflare saw when a VPN or proxy forwards too", async () => {
    const r = await ipFor(TRAEFIK, {
      "x-forwarded-for": `10.1.2.3, 203.0.113.9, ${CLOUDFLARE}`,
    })
    expect(r.ip).toBe("203.0.113.9")
  })

  it("can't be chosen by the client", async () => {
    const r = await ipFor(TRAEFIK, {
      "x-forwarded-for": `6.6.6.6, 203.0.113.9, ${CLOUDFLARE}`,
      [CLIENT_IP_HEADER]: "1.1.1.1",
    })
    expect(r).toEqual({ ip: "203.0.113.9", header: "203.0.113.9" })
  })

  it("ignores forwarded headers from an untrusted peer", async () => {
    const r = await ipFor("198.51.100.20", { "x-forwarded-for": "6.6.6.6" })
    expect(r.ip).toBe("198.51.100.20")
  })

  it("is the peer when nothing is forwarded", async () => {
    expect((await ipFor(TRAEFIK, {})).header).toBe(TRAEFIK)
  })
})
