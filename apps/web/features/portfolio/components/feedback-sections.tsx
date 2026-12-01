"use client"

import {
  HIRE_BUDGETS,
  type Portfolio,
  type PortfolioInquiry,
  type PortfolioTestimonial,
} from "@workspace/contracts"
import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import { Checkbox } from "@workspace/ui/components/checkbox"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import { Tabs, TabsList, TabsTrigger } from "@workspace/ui/components/tabs"
import Link from "next/link"
import * as React from "react"
import { toast } from "sonner"

import { FormSection } from "@/components/form/field"
import { usePermissions } from "@/components/permissions/can"
import { useWorkspaceStore } from "@/features/workspace"
import { errorMessage } from "@/lib/api"

import {
  useInquiries,
  useInquiryAction,
  useReviewTestimonial,
  useTestimonials,
  useUpdatePortfolio,
} from "../api/queries"

const day = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
    new Date(iso)
  )

// ── "Hire me" ─────────────────────────────────────────────────────────────

/** The button on the page, the inbox it fills, and what to do with each. */
export function HireSection({
  portfolio,
  canManage,
}: {
  portfolio: Portfolio
  canManage: boolean
}) {
  const update = useUpdatePortfolio()
  const s = portfolio.settings
  const [intro, setIntro] = React.useState(s.hireIntro ?? "")
  React.useEffect(() => setIntro(s.hireIntro ?? ""), [s.hireIntro])

  const save = (body: { hireEnabled?: boolean; hireIntro?: string | null }) =>
    update.mutate(body, {
      onSuccess: () => toast.success("Saved"),
      onError: (e) => toast.error(errorMessage(e)),
    })

  return (
    <FormSection
      title="Hire me"
      description="A button on your page that lets people send you a request. Requests wait here; nothing becomes a client until you say so."
    >
      <div className="flex flex-col gap-4 sm:col-span-2">
        <Label className="flex items-start gap-2 font-normal">
          <Checkbox
            checked={s.hireEnabled}
            disabled={!canManage || update.isPending}
            onCheckedChange={(v) => save({ hireEnabled: Boolean(v) })}
          />
          <span>
            Show the Hire me button
            <span className="block text-xs text-muted-foreground">
              People send their name, email, a message and a rough size. You get
              an email you can reply to.
            </span>
          </span>
        </Label>
        {s.hireEnabled ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pf-hire-intro">A line above the form</Label>
            <div className="flex flex-wrap gap-2">
              <Input
                id="pf-hire-intro"
                className="min-w-0 flex-1"
                value={intro}
                maxLength={300}
                disabled={!canManage}
                placeholder="Booking new projects from March"
                onChange={(e) => setIntro(e.target.value)}
              />
              {canManage && intro !== (s.hireIntro ?? "") ? (
                <Button
                  size="sm"
                  disabled={update.isPending}
                  onClick={() => save({ hireIntro: intro.trim() || null })}
                >
                  Save
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
        <Inbox canManage={canManage} />
      </div>
    </FormSection>
  )
}

function Inbox({ canManage }: { canManage: boolean }) {
  const [status, setStatus] = React.useState<"new" | "converted" | "archived">(
    "new"
  )
  const inquiries = useInquiries(status, canManage)
  if (!canManage) return null
  const items = inquiries.data?.items ?? []
  return (
    <div className="flex flex-col gap-3">
      <Tabs value={status} onValueChange={(v) => setStatus(v as typeof status)}>
        <TabsList>
          <TabsTrigger value="new">New</TabsTrigger>
          <TabsTrigger value="converted">Made clients</TabsTrigger>
          <TabsTrigger value="archived">Archived</TabsTrigger>
        </TabsList>
      </Tabs>
      {inquiries.isPending ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : items.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          {status === "new"
            ? "No new requests. They'll show up here when someone uses Hire me."
            : "Nothing here."}
        </p>
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border text-sm">
          {items.map((i) => (
            <InquiryRow key={i.id} inquiry={i} />
          ))}
        </ul>
      )}
    </div>
  )
}

function InquiryRow({ inquiry: i }: { inquiry: PortfolioInquiry }) {
  const act = useInquiryAction()
  const slug = useWorkspaceStore((s) => s.workspace?.slug)
  const { can } = usePermissions()
  const run = (action: "convert" | "archive") =>
    act.mutate(
      { id: i.id, action },
      {
        onSuccess: () =>
          toast.success(
            action === "convert" ? "Added as a client" : "Archived"
          ),
        onError: (e) => toast.error(errorMessage(e)),
      }
    )
  return (
    <li className="flex flex-col gap-2 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="font-medium">
          {i.name}
          {i.company ? (
            <span className="font-normal text-muted-foreground">
              {" "}
              · {i.company}
            </span>
          ) : null}
        </p>
        <span className="text-xs text-muted-foreground">
          {day(i.createdAt)}
        </span>
      </div>
      <p className="whitespace-pre-line">{i.message}</p>
      <p className="text-xs text-muted-foreground">
        {i.email}
        {i.budget ? ` · ${HIRE_BUDGETS[i.budget]}` : ""}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          nativeButton={false}
          render={
            <a
              href={`mailto:${i.email}?subject=${encodeURIComponent("Re: your message")}`}
            />
          }
        >
          Reply
        </Button>
        {i.status === "converted" && i.clientId ? (
          <Button
            size="sm"
            variant="outline"
            nativeButton={false}
            render={<Link href={`/${slug}/clients/${i.clientId}`} />}
          >
            Open client
          </Button>
        ) : (
          <>
            {can("client.create") ? (
              <Button
                size="sm"
                disabled={act.isPending}
                onClick={() => run("convert")}
              >
                Make a client
              </Button>
            ) : null}
            {i.status === "new" ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={act.isPending}
                onClick={() => run("archive")}
              >
                Archive
              </Button>
            ) : null}
          </>
        )}
      </div>
    </li>
  )
}

// ── Testimonials ──────────────────────────────────────────────────────────

const STATUS_LABEL: Record<PortfolioTestimonial["status"], string> = {
  pending: "Waiting for you",
  approved: "On your page",
  hidden: "Hidden",
  removal_requested: "Client asked to remove",
}

/** What clients wrote in the portal: shown only once approved. */
export function TestimonialsSection({
  canManage,
  showcase,
}: {
  canManage: boolean
  showcase: boolean
}) {
  const testimonials = useTestimonials(canManage)
  const review = useReviewTestimonial()
  const slug = useWorkspaceStore((s) => s.workspace?.slug)
  if (!canManage) return null
  const items = testimonials.data?.items ?? []

  const run = (id: string, action: "approve" | "hide" | "delete") =>
    review.mutate(
      { id, action },
      {
        onSuccess: () =>
          toast.success(
            action === "approve"
              ? "Shown on your page"
              : action === "hide"
                ? "Hidden"
                : "Deleted"
          ),
        onError: (e) => toast.error(errorMessage(e)),
      }
    )

  return (
    <FormSection
      title="Testimonials"
      description="Clients can write a few words in the client portal once an invoice is paid. Nothing shows until you approve it."
    >
      <div className="flex flex-col gap-3 sm:col-span-2">
        {!showcase ? (
          <p className="rounded-lg border border-dashed p-3 text-sm">
            Testimonials show on your page on the Pro and Team plans. You can
            still collect and approve them now.{" "}
            <Link className="underline" href={`/${slug}/settings/billing`}>
              See plans
            </Link>
          </p>
        ) : null}
        {testimonials.isPending ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : items.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            No testimonials yet. After a client pays, the client portal asks
            them for a few words.
          </p>
        ) : (
          <ul className="flex flex-col divide-y rounded-lg border text-sm">
            {items.map((t) => (
              <li key={t.id} className="flex flex-col gap-2 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">
                    {t.authorName}
                    <span className="font-normal text-muted-foreground">
                      {t.authorRole ? ` · ${t.authorRole}` : ""} ·{" "}
                      {t.clientName}
                    </span>
                  </p>
                  <Badge
                    variant={
                      t.status === "pending" || t.status === "removal_requested"
                        ? "default"
                        : "outline"
                    }
                  >
                    {STATUS_LABEL[t.status]}
                  </Badge>
                </div>
                <blockquote className="border-l-2 pl-3 whitespace-pre-line">
                  {t.body}
                </blockquote>
                <div className="flex flex-wrap gap-2">
                  {t.status !== "approved" &&
                  t.status !== "removal_requested" ? (
                    <Button
                      size="sm"
                      disabled={review.isPending}
                      onClick={() => run(t.id, "approve")}
                    >
                      Approve
                    </Button>
                  ) : null}
                  {t.status !== "hidden" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={review.isPending}
                      onClick={() => run(t.id, "hide")}
                    >
                      Hide
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={review.isPending}
                    onClick={() => run(t.id, "delete")}
                  >
                    Delete
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </FormSection>
  )
}
