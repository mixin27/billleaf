import { z } from "zod"

import { optionalText } from "../common/locale.js"

/**
 * What the public portfolio collects (docs/adr/0022): testimonials from
 * clients through the client portal, shown only once the owner approves
 * them, and "Hire me" requests, kept in an inbox until the owner turns one
 * into a client.
 */

// ── Testimonials ──────────────────────────────────────────────────────────

export const TESTIMONIAL_STATUSES = [
  "pending",
  "approved",
  "hidden",
  "removal_requested",
] as const
export const testimonialStatusSchema = z.enum(TESTIMONIAL_STATUSES)
export type TestimonialStatus = z.infer<typeof testimonialStatusSchema>

/** What a client writes in the portal. */
export const portalTestimonialInputSchema = z.object({
  body: z
    .string()
    .trim()
    .min(10, "A sentence or two, please")
    .max(500, "At most 500 characters"),
  authorName: z.string().trim().min(1, "Required").max(80),
  /** "Owner, Corner Café". */
  authorRole: optionalText(80),
  /** The client agrees to it being shown on the public page. */
  consent: z.literal(true, { error: "Tick the box to agree" }),
})
export type PortalTestimonialInput = z.input<
  typeof portalTestimonialInputSchema
>

/** The portal's view: the client's own testimonial and whether they can write one. */
export const portalTestimonialSchema = z.object({
  /** At least one invoice paid in full. */
  canWrite: z.boolean(),
  businessName: z.string(),
  testimonial: z
    .object({
      body: z.string(),
      authorName: z.string(),
      authorRole: z.string().nullable(),
      status: testimonialStatusSchema,
      updatedAt: z.iso.datetime(),
    })
    .nullable(),
})
export type PortalTestimonial = z.infer<typeof portalTestimonialSchema>

/** The owner's view (settings). */
export const portfolioTestimonialSchema = z.object({
  id: z.string(),
  clientId: z.string(),
  clientName: z.string(),
  body: z.string(),
  authorName: z.string(),
  authorRole: z.string().nullable(),
  status: testimonialStatusSchema,
  createdAt: z.iso.datetime(),
  approvedAt: z.iso.datetime().nullable(),
})
export type PortfolioTestimonial = z.infer<typeof portfolioTestimonialSchema>

export const portfolioTestimonialListSchema = z.object({
  items: z.array(portfolioTestimonialSchema),
})

/** On the public page: the words and who said them, nothing else. */
export const publicTestimonialSchema = z.object({
  id: z.string(),
  body: z.string(),
  authorName: z.string(),
  authorRole: z.string().nullable(),
})
export type PublicTestimonial = z.infer<typeof publicTestimonialSchema>

// ── "Hire me" ─────────────────────────────────────────────────────────────

/** A rough size, so the owner knows what's being asked (no currency). */
export const HIRE_BUDGETS = {
  small: "A small job",
  medium: "A project of a few weeks",
  large: "A large project",
  ongoing: "Ongoing work",
  unsure: "Not sure yet",
} as const
export const hireBudgetSchema = z.enum(
  Object.keys(HIRE_BUDGETS) as [
    keyof typeof HIRE_BUDGETS,
    ...(keyof typeof HIRE_BUDGETS)[],
  ]
)
export type HireBudget = z.infer<typeof hireBudgetSchema>

/** A signed, timed token the form must send back (see ADR-0022). */
export const hireTokenSchema = z.object({
  token: z.string(),
  /** Set when the form must show Cloudflare Turnstile (ADR-0023). */
  turnstileSiteKey: z.string().nullable(),
})

export const hireInquiryInputSchema = z.object({
  name: z.string().trim().min(1, "Required").max(100),
  email: z.email("Enter an email address").max(254),
  company: optionalText(120),
  message: z
    .string()
    .trim()
    .min(10, "Tell them a little about the work")
    .max(1000, "At most 1,000 characters"),
  budget: hireBudgetSchema.nullish().transform((v) => v ?? null),
  /** Left empty by people; bots fill it in. */
  website: z.string().max(300).optional(),
  token: z.string().min(1).max(500),
  /** Cloudflare Turnstile's token, when the form shows it. */
  turnstile: z.string().max(4096).optional(),
})
export type HireInquiryInput = z.input<typeof hireInquiryInputSchema>

export const INQUIRY_STATUSES = ["new", "converted", "archived"] as const
export const inquiryStatusSchema = z.enum(INQUIRY_STATUSES)

export const portfolioInquirySchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  company: z.string().nullable(),
  message: z.string(),
  budget: hireBudgetSchema.nullable(),
  status: inquiryStatusSchema,
  /** The client it became. */
  clientId: z.string().nullable(),
  createdAt: z.iso.datetime(),
})
export type PortfolioInquiry = z.infer<typeof portfolioInquirySchema>

export const portfolioInquiryListQuerySchema = z.object({
  status: inquiryStatusSchema.optional(),
})

export const portfolioInquiryListSchema = z.object({
  items: z.array(portfolioInquirySchema),
})
