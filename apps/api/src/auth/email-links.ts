/**
 * Links in auth emails point at the web app, never at the API: a token in a
 * link to the API domain that then bounces to the web looks like phishing
 * to Chrome (Safe Browsing showed "Dangerous site" on them). The web pages
 * call the API themselves.
 */

/**
 * Where to go after verifying, as a web path. Better Auth puts the
 * sign-up's `callbackURL` on the link it built; only paths on the web app
 * are kept (an absolute URL on the web's origin, or a relative path).
 */
export function webNextPath(
  betterAuthUrl: string,
  webUrl: string
): string | null {
  let callback: string | null
  try {
    callback = new URL(betterAuthUrl).searchParams.get("callbackURL")
  } catch {
    return null
  }
  if (!callback) return null
  if (callback.startsWith("/") && !callback.startsWith("//"))
    return callback === "/" ? null : callback
  try {
    const target = new URL(callback)
    if (target.origin !== new URL(webUrl).origin) return null
    const path = `${target.pathname}${target.search}`
    return path === "/" ? null : path
  } catch {
    return null
  }
}

/** The web page that verifies the address (`/verify-email/confirm`). */
export function verifyEmailLink(opts: {
  webUrl: string
  token: string
  betterAuthUrl: string
}): string {
  const link = new URL("/verify-email/confirm", opts.webUrl)
  link.searchParams.set("token", opts.token)
  const next = webNextPath(opts.betterAuthUrl, opts.webUrl)
  if (next) link.searchParams.set("next", next)
  return link.toString()
}

/** The web page where a new password is chosen. */
export function resetPasswordLink(opts: {
  webUrl: string
  token: string
}): string {
  const link = new URL("/reset-password", opts.webUrl)
  link.searchParams.set("token", opts.token)
  return link.toString()
}
