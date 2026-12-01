import {
  ChampionIcon,
  Globe02Icon,
  LanguageSkillIcon,
  Location01Icon,
  SparklesIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { LogoMark } from "@workspace/brand/logo"
import type { PublicPortfolio } from "@workspace/contracts"
import { Badge } from "@workspace/ui/components/badge"
import { cn } from "@workspace/ui/lib/utils"
import Link from "next/link"

import { money } from "@/lib/format"

import { publicLogoUrl, statLines, tierCount } from "../public"
import { BadgeShelf } from "./badge-shelf"
import { HireMeButton } from "./hire-dialog"
import { PageBeacon } from "./page-beacon"
import { RecapSection } from "./recap-section"
import { LeafMedallion } from "./leaf-medallion"

/**
 * billleaf.com/p/<handle>: a business's public page, built only from what
 * the API allows (blocks already filtered and ordered). The leaf and its
 * badges lead: a medallion in the hero and the badge shelf right under it,
 * then the owner's blocks in their order. Server-rendered; only the shelf
 * runs in the browser (its celebrations).
 */
export function PublicPortfolioPage({
  portfolio: p,
}: {
  portfolio: PublicPortfolio
}) {
  return (
    <div className="relative min-h-svh bg-background">
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 h-72 bg-emerald-50 dark:bg-emerald-950/40"
      />
      <main className="relative mx-auto flex w-full max-w-3xl flex-col gap-10 px-4 py-10 sm:py-14">
        <PageBeacon handle={p.handle} />
        <Hero p={p} />
        {p.leaf ? <Shelf p={p} /> : null}
        {p.recap ? (
          <RecapSection
            recap={p.recap}
            imageUrl={`/p/${p.handle}/recap-image`}
          />
        ) : null}

        {p.blocks.map((key) => {
          switch (key) {
            case "profile":
              return p.about ? <AboutBlock key={key} about={p.about} /> : null
            case "services":
              return p.services.length ? (
                <ServicesBlock key={key} p={p} />
              ) : null
            case "work":
              return p.work.length ? <WorkBlock key={key} p={p} /> : null
            case "stats":
              return p.stats ? <StatsBlock key={key} p={p} /> : null
            case "testimonials":
              return p.testimonials?.length ? (
                <TestimonialsBlock key={key} p={p} />
              ) : null
            default:
              // The leaf leads the page (hero and shelf), whatever its place.
              return null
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

function Hero({ p }: { p: PublicPortfolio }) {
  const logo = publicLogoUrl(p)
  const facts = [
    p.location ? { icon: Location01Icon, text: p.location } : null,
    p.languages.length
      ? { icon: LanguageSkillIcon, text: p.languages.join(", ") }
      : null,
  ].filter((f) => f !== null)
  return (
    <header className="grid items-center gap-6 rounded-3xl border bg-card p-6 sm:grid-cols-[auto_minmax(0,1fr)] sm:p-8">
      {p.leaf ? (
        <LeafMedallion
          stage={p.leaf.stage}
          level={p.leaf.level}
          levelName={p.leaf.levelName}
          progress={p.leaf.progress}
          size={200}
          className="mx-auto"
        />
      ) : null}
      <div className="flex min-w-0 flex-col gap-3 text-center sm:text-left">
        {p.leaf ? (
          <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
            <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
              {p.leaf.levelName} · level {p.leaf.level} of 15
            </p>
            {p.leaf.rank ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
                <HugeiconsIcon icon={ChampionIcon} size={14} aria-hidden />
                {p.leaf.rank.band} in {p.leaf.rank.category} ·{" "}
                {p.leaf.rank.year}
              </span>
            ) : null}
          </div>
        ) : null}
        <div className="flex items-center justify-center gap-3 sm:justify-start">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logo}
              alt=""
              width={48}
              height={48}
              className="size-12 shrink-0 rounded-xl border bg-white object-contain"
            />
          ) : null}
          <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            {p.name}
          </h1>
        </div>
        {p.tagline ? (
          <p className="text-lg text-muted-foreground">{p.tagline}</p>
        ) : null}
        {facts.length || p.website ? (
          <ul className="flex flex-wrap justify-center gap-2 text-sm sm:justify-start">
            {facts.map((f) => (
              <li
                key={f.text}
                className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1"
              >
                <HugeiconsIcon icon={f.icon} size={14} aria-hidden />
                {f.text}
              </li>
            ))}
            {p.website ? (
              <li>
                <a
                  href={p.website}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 hover:bg-muted/70"
                >
                  <HugeiconsIcon icon={Globe02Icon} size={14} aria-hidden />
                  {p.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}
                </a>
              </li>
            ) : null}
          </ul>
        ) : null}
        {/* Optional chaining: a response cached before P2 has no hire. */}
        {p.hire?.enabled ? (
          <HireMeButton handle={p.handle} name={p.name} intro={p.hire.intro} />
        ) : null}
        {p.leaf?.nextGoal ? (
          <p className="inline-flex items-center justify-center gap-1.5 text-sm text-muted-foreground sm:justify-start">
            <HugeiconsIcon
              icon={SparklesIcon}
              size={16}
              className="shrink-0 text-amber-500"
              aria-hidden
            />
            Next goal · {p.leaf.nextGoal}
          </p>
        ) : null}
      </div>
    </header>
  )
}

function Shelf({ p }: { p: PublicPortfolio }) {
  const leaf = p.leaf!
  return (
    <section className="flex flex-col gap-4" aria-labelledby="badges-title">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="badges-title" className="text-lg font-semibold">
          Badges
        </h2>
        <span className="text-sm text-muted-foreground">
          {tierCount(leaf.badges)}
        </span>
      </div>
      <BadgeShelf badges={leaf.badges} scope={p.handle} />
    </section>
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
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function AboutBlock({ about }: { about: string }) {
  return (
    <Section title="About">
      <p className="text-base leading-relaxed whitespace-pre-line">{about}</p>
    </Section>
  )
}

function ServicesBlock({ p }: { p: PublicPortfolio }) {
  return (
    <Section title="Services">
      <ul className="grid gap-3 sm:grid-cols-2">
        {p.services.map((s) => (
          <li
            key={s.id}
            className="rounded-2xl border border-t-4 border-t-emerald-500 bg-card p-5 transition-transform motion-safe:hover:-translate-y-0.5"
          >
            <p className="font-medium">{s.title}</p>
            {s.description ? (
              <p className="mt-1 text-sm text-muted-foreground">
                {s.description}
              </p>
            ) : null}
            {s.fromAmount && s.currency ? (
              <p className="mt-3 text-sm font-medium">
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
      <ul className="grid gap-3">
        {p.work.map((w) => (
          <li
            key={w.id}
            className="rounded-2xl border bg-card p-5 transition-transform motion-safe:hover:-translate-y-0.5"
          >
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
          <div key={s.label} className="rounded-2xl bg-muted p-4">
            <dt className="sr-only">{s.label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{s.value}</dd>
            <dd className="text-xs text-muted-foreground" aria-hidden>
              {s.label}
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  )
}

function TestimonialsBlock({ p }: { p: PublicPortfolio }) {
  return (
    <Section title="What clients say">
      <ul className="grid gap-3 sm:grid-cols-2">
        {p.testimonials.map((t, i) => (
          <li
            key={t.id}
            className={cn(
              "relative flex flex-col gap-3 rounded-2xl border bg-card p-5",
              i % 2 ? "sm:rotate-[0.6deg]" : "sm:-rotate-[0.6deg]"
            )}
          >
            <span
              aria-hidden
              className="absolute -top-3 left-4 font-serif text-5xl leading-none text-emerald-500"
            >
              “
            </span>
            <blockquote className="pt-2 leading-relaxed whitespace-pre-line">
              {t.body}
            </blockquote>
            <p className="text-sm">
              <span className="font-medium">{t.authorName}</span>
              {t.authorRole ? (
                <span className="text-muted-foreground"> · {t.authorRole}</span>
              ) : null}
            </p>
          </li>
        ))}
      </ul>
    </Section>
  )
}
