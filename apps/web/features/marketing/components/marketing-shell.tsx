import { Button } from "@workspace/ui/components/button"
import { Logo } from "@workspace/brand/logo"
import Link from "next/link"

import { docsUrl } from "@/lib/docs"

import { siteConfig } from "@/config/site"
import { NoticeBanner, StatusLink } from "@/features/status"

import { hasSessionCookie } from "../lib/signed-in"

/** Header and footer for the public pages (home, pricing, legal). */
export async function MarketingShell({
  children,
}: {
  children: React.ReactNode
}) {
  const signedIn = await hasSessionCookie()
  return (
    <div className="flex min-h-svh flex-col bg-background">
      <NoticeBanner />
      <header className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 sm:px-6">
          <Link href="/" aria-label="billleaf home">
            <Logo height={34} />
          </Link>
          <nav className="ml-auto flex items-center gap-1 sm:gap-2">
            <Button
              variant="ghost"
              size="sm"
              nativeButton={false}
              render={<Link href="/pricing" />}
            >
              Pricing
            </Button>
            <Button
              variant="ghost"
              size="sm"
              nativeButton={false}
              render={<a href={docsUrl()} />}
            >
              Docs
            </Button>
            {signedIn ? (
              <Button
                size="sm"
                nativeButton={false}
                render={<Link href="/app" />}
              >
                Open app
              </Button>
            ) : (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  nativeButton={false}
                  render={<Link href="/sign-in" />}
                >
                  Sign in
                </Button>
                <Button
                  size="sm"
                  nativeButton={false}
                  render={<Link href="/sign-up" />}
                >
                  Start free
                </Button>
              </>
            )}
          </nav>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:px-6">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <p>
              © {new Date().getFullYear()}{" "}
              {siteConfig.legalEntity ?? siteConfig.name}
            </p>
            <Endorsement />
          </div>
          <nav className="flex flex-wrap gap-x-4 gap-y-1 sm:ml-auto">
            <Link href="/pricing" className="hover:text-foreground">
              Pricing
            </Link>
            <a href={docsUrl()} className="hover:text-foreground">
              Docs
            </a>
            <a
              href={docsUrl("/docs/developers")}
              className="hover:text-foreground"
            >
              Developers
            </a>
            <Link href="/terms" className="hover:text-foreground">
              Terms
            </Link>
            <Link href="/privacy" className="hover:text-foreground">
              Privacy
            </Link>
            <Link href="/contact" className="hover:text-foreground">
              Contact
            </Link>
            <StatusLink className="hover:text-foreground" />
          </nav>
        </div>
      </footer>
    </div>
  )
}

/** The company's "by …" badge, when the deployment provides one. */
function Endorsement() {
  const e = siteConfig.endorsement
  if (!e) return null
  const label = siteConfig.legalEntity
    ? `${siteConfig.name} is made by ${siteConfig.legalEntity}`
    : `Who makes ${siteConfig.name}`
  const badge = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- remote SVG badge */}
      <img src={e.light} alt={label} className="h-5 w-auto dark:hidden" />
      {/* eslint-disable-next-line @next/next/no-img-element -- remote SVG badge */}
      <img src={e.dark} alt={label} className="hidden h-5 w-auto dark:block" />
    </>
  )
  return e.href ? (
    <a
      href={e.href}
      target="_blank"
      rel="noreferrer"
      className="opacity-90 hover:opacity-100"
    >
      {badge}
    </a>
  ) : (
    badge
  )
}
