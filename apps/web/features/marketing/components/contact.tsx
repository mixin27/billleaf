import Link from "next/link"

import { siteConfig } from "@/config/site"
import { docsUrl } from "@/lib/docs"

/**
 * /contact: how to reach us. Also the Support URL in the App Store and
 * Google Play listings.
 */
export function ContactPage() {
  const mail = `mailto:${siteConfig.supportEmail}`
  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-14 text-sm leading-relaxed sm:px-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Contact us</h1>
        <p className="text-base text-muted-foreground">
          Questions, problems or ideas about {siteConfig.name}, on the web or in
          the app: we read every message and usually answer within two working
          days.
        </p>
      </header>

      <section className="flex flex-col gap-2 rounded-xl border bg-card p-6">
        <h2 className="text-base font-semibold">Email</h2>
        <a className="text-lg font-medium underline" href={mail}>
          {siteConfig.supportEmail}
        </a>
        <p className="text-muted-foreground">
          Write from the email you sign in with, and tell us your workspace
          name, whether you were on the web, iPhone or Android, and what you
          expected to happen. A screenshot helps.
        </p>
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        <section className="flex flex-col gap-1 rounded-xl border p-5">
          <h2 className="font-semibold">Help and guides</h2>
          <p className="text-muted-foreground">
            How invoices, time tracking, cashbooks, the client portal and the
            mobile app work.
          </p>
          <a className="mt-1 underline" href={docsUrl()}>
            Read the docs
          </a>
        </section>
        <section className="flex flex-col gap-1 rounded-xl border p-5">
          <h2 className="font-semibold">Plans and billing</h2>
          <p className="text-muted-foreground">
            Paying for a plan, renewals, and what each plan includes.
          </p>
          <Link className="mt-1 underline" href="/pricing">
            See pricing
          </Link>
        </section>
        <section className="flex flex-col gap-1 rounded-xl border p-5">
          <h2 className="font-semibold">Your data and privacy</h2>
          <p className="text-muted-foreground">
            Ask for a copy of your data, a correction or deletion at the same
            address. We answer within 30 days.
          </p>
          <Link className="mt-1 underline" href="/privacy">
            Privacy Policy
          </Link>
        </section>
        <section className="flex flex-col gap-1 rounded-xl border p-5">
          <h2 className="font-semibold">Delete your account</h2>
          <p className="text-muted-foreground">
            Do it yourself in the app or on the web, any time.
          </p>
          <Link className="mt-1 underline" href="/account-deletion">
            How to delete your account
          </Link>
        </section>
      </div>

      <p className="text-muted-foreground">
        Got a document from a business that uses {siteConfig.name}? For
        questions about an invoice, quote or contract, contact that business
        directly: they control it.
        {siteConfig.legalEntity
          ? ` ${siteConfig.name} is run by ${siteConfig.legalEntity}, ${siteConfig.legalCountry}.`
          : null}
      </p>
    </article>
  )
}
