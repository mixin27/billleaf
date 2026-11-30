import { describe, expect, it } from "vitest"

import {
  resetPasswordLink,
  verifyEmailLink,
  webNextPath,
} from "./email-links.js"

const WEB = "https://billleaf.com"
const API = "https://api.billleaf.com"
const baUrl = (callbackURL?: string) =>
  `${API}/api/auth/verify-email?token=t0k${
    callbackURL === undefined
      ? ""
      : `&callbackURL=${encodeURIComponent(callbackURL)}`
  }`

describe("verifyEmailLink", () => {
  it("points at the web app, keeping the sign-up's next page", () => {
    expect(
      verifyEmailLink({
        webUrl: WEB,
        token: "abc",
        betterAuthUrl: baUrl(`${WEB}/onboarding`),
      })
    ).toBe(`${WEB}/verify-email/confirm?token=abc&next=%2Fonboarding`)
  })

  it("leaves next out when there is none (admin resend)", () => {
    expect(
      verifyEmailLink({ webUrl: WEB, token: "abc", betterAuthUrl: baUrl() })
    ).toBe(`${WEB}/verify-email/confirm?token=abc`)
    expect(
      verifyEmailLink({ webUrl: WEB, token: "abc", betterAuthUrl: baUrl("/") })
    ).toBe(`${WEB}/verify-email/confirm?token=abc`)
  })
})

describe("webNextPath", () => {
  it("keeps paths on the web app", () => {
    expect(webNextPath(baUrl(`${WEB}/accept-invitation/x?y=1`), WEB)).toBe(
      "/accept-invitation/x?y=1"
    )
    expect(webNextPath(baUrl("/settings"), WEB)).toBe("/settings")
  })

  it("drops other sites and protocol-relative paths", () => {
    expect(webNextPath(baUrl("https://evil.example/x"), WEB)).toBeNull()
    expect(webNextPath(baUrl("//evil.example/x"), WEB)).toBeNull()
    expect(webNextPath(baUrl(`${API}/x`), WEB)).toBeNull()
    expect(webNextPath("not a url", WEB)).toBeNull()
  })
})

describe("resetPasswordLink", () => {
  it("points at the web page with the token", () => {
    expect(resetPasswordLink({ webUrl: WEB, token: "r3s" })).toBe(
      `${WEB}/reset-password?token=r3s`
    )
  })
})
