export const siteConfig = {
  name: "Billleaf",
  tagline: "Your work. Your business. One place.",
  description:
    "An all-in-one workspace for freelancers to manage clients, agreements, projects, time, and finances.",
  /**
   * Support and privacy requests: the legal pages, Contact, the footer and
   * the app stores. Override with NEXT_PUBLIC_SUPPORT_EMAIL.
   */
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "support@billleaf.com",
  /**
   * The company that runs Billleaf, as registered (the legal pages and the
   * store listings). Set NEXT_PUBLIC_LEGAL_ENTITY in the deployment; without
   * it the pages say "the company that operates Billleaf".
   */
  legalEntity: process.env.NEXT_PUBLIC_LEGAL_ENTITY || null,
  /**
   * The company's "by …" badge in the footer (light and dark SVG URLs) and
   * the site it links to. All three come from the deployment so the
   * company's name and files stay out of this repo; without them, no badge.
   */
  endorsement: process.env.NEXT_PUBLIC_ENDORSEMENT_BADGE
    ? {
        light: process.env.NEXT_PUBLIC_ENDORSEMENT_BADGE,
        dark:
          process.env.NEXT_PUBLIC_ENDORSEMENT_BADGE_DARK ||
          process.env.NEXT_PUBLIC_ENDORSEMENT_BADGE,
        href: process.env.NEXT_PUBLIC_LEGAL_ENTITY_URL || null,
      }
    : null,
  /** Where that company is registered (governing law). */
  legalCountry: "Myanmar",
  /** Date the Terms and Privacy Policy last changed (update with the text). */
  legalUpdated: "4 December 2026",
} as const
