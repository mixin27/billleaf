import { GrowingLeaf } from "@workspace/brand/growing-leaf"
import { LogoMark } from "@workspace/brand/logo"
import type { PublicPortfolio } from "@workspace/contracts"
import { Badge } from "@workspace/ui/components/badge"
import Link from "next/link"

import { money } from "@/lib/format"

import { publicLogoUrl, statLines } from "../public"

/**
 * billleaf.com/p/<handle>: a business's public page, built only from what
 * the API allows (blocks already filtered and ordered). Server-rendered.
 */
export function PublicPortfolioPage({
  portfolio: p,
}: {
  portfolio: PublicPortfolio
}) {
  const logo = publicLogoUrl(p)
  return (
    <div className="min-h-svh bg-background">
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-10 px-4 py-12 sm:py-16">
        <header className="flex items-start gap-4">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logo}
              alt=""
              width={64}
              height={64}
              className="size-16 shrink-0 rounded-xl border bg-white object-contain"
            />
          ) : null}
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
              {p.name}
            </h1>
            {p.tagline ? (
              <p className="mt-1 text-base text-muted-foreground">
                {p.tagline}
              </p>
            ) : null}
          </div>
        </header>

        {p.blocks.map((key) => {
          switch (key) {
            case "profile":
              return <ProfileBlock key={key} p={p} />
            case "services":
              return p.services.length ? (
                <ServicesBlock key={key} p={p} />
              ) : null
            case "work":
              return p.work.length ? <WorkBlock key={key} p={p} /> : null
            case "stats":
              return p.stats ? <StatsBlock key={key} p={p} /> : null
            case "leaf":
              return p.leaf ? <LeafBlock key={key} p={p} /> : null
          }
        })}

        <footer className="border-t pt-6 text-center text-xs text-muted-foreground">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 hover:text-foreground"
          >
            <LogoMark size={16} aria-hidden />
            Made with Billleaf
          </Link>
        </footer>
      </main>
    </div>
  )
}

function Section({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-sm font-medium tracking-wide text-muted-foreground uppercase">
        {title}
      </h2>
      {children}
    </section>
  )
}

function ProfileBlock({ p }: { p: PublicPortfolio }) {
  const facts = [
    p.location,
    p.languages.length ? p.languages.join(", ") : null,
  ].filter(Boolean)
  if (!p.about && !facts.length && !p.website) return null
  return (
    <Section title="About">
      {p.about ? (
        <p className="text-base leading-relaxed whitespace-pre-line">
          {p.about}
        </p>
      ) : null}
      {facts.length || p.website ? (
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          {facts.map((f) => (
            <span key={f}>{f}</span>
          ))}
          {p.website ? (
            <a
              href={p.website}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="underline underline-offset-2 hover:text-foreground"
            >
              {p.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}
            </a>
          ) : null}
        </p>
      ) : null}
    </Section>
  )
}

function ServicesBlock({ p }: { p: PublicPortfolio }) {
  return (
    <Section title="Services">
      <ul className="grid gap-3 sm:grid-cols-2">
        {p.services.map((s) => (
          <li key={s.id} className="rounded-xl border p-4">
            <p className="font-medium">{s.title}</p>
            {s.description ? (
              <p className="mt-1 text-sm text-muted-foreground">
                {s.description}
              </p>
            ) : null}
            {s.fromAmount && s.currency ? (
              <p className="mt-2 text-sm">
                From {money(s.fromAmount, s.currency)}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </Section>
  )
}

function WorkBlock({ p }: { p: PublicPortfolio }) {
  return (
    <Section title="Selected work">
      <ul className="flex flex-col gap-3">
        {p.work.map((w) => (
          <li key={w.id} className="rounded-xl border p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <p className="font-medium">{w.title}</p>
              {w.year ? (
                <span className="text-sm text-muted-foreground">{w.year}</span>
              ) : null}
            </div>
            {w.clientName ? (
              <p className="text-sm text-muted-foreground">
                for {w.clientName}
              </p>
            ) : null}
            {w.summary ? (
              <p className="mt-2 text-sm leading-relaxed whitespace-pre-line">
                {w.summary}
              </p>
            ) : null}
            {w.tags.length ? (
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {w.tags.map((t) => (
                  <li key={t}>
                    <Badge variant="secondary">{t}</Badge>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </Section>
  )
}

function StatsBlock({ p }: { p: PublicPortfolio }) {
  return (
    <Section title="At a glance">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {statLines(p.stats!).map((s) => (
          <div key={s.label} className="rounded-xl border p-4">
            <dt className="sr-only">{s.label}</dt>
            <dd className="text-xl font-semibold tabular-nums">{s.value}</dd>
            <dd className="text-xs text-muted-foreground" aria-hidden>
              {s.label}
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  )
}

function LeafBlock({ p }: { p: PublicPortfolio }) {
  const leaf = p.leaf!
  return (
    <Section title="Growing with Billleaf">
      <div className="flex flex-col gap-4 rounded-xl border p-4 sm:flex-row sm:items-center">
        <GrowingLeaf stage={leaf.stage} size={96} className="shrink-0" />
        <div className="flex min-w-0 flex-col gap-3">
          <p className="text-sm">
            <span className="font-medium">{leaf.levelName}</span>
            <span className="text-muted-foreground">
              {" "}
              · level {leaf.level} of 15
            </span>
          </p>
          {leaf.badges.length ? (
            <ul className="flex flex-wrap gap-1.5" aria-label="Badges">
              {leaf.badges.map((b) => (
                <li key={b.key}>
                  <Badge variant="outline">
                    {b.label} · {b.tierName}
                  </Badge>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </Section>
  )
}
