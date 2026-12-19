import { Marked } from "marked"

import { type EmailMessage, esc, renderEmail } from "./layout.js"

/**
 * Markdown for broadcasts (admin-written). Raw HTML is shown as text, links
 * must be http(s) or mailto, images are kept to the email's width.
 */
const md = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    html({ text }) {
      return esc(text)
    },
    link({ href, title, tokens }) {
      const label = this.parser.parseInline(tokens)
      if (!/^(https?:|mailto:)/i.test(href)) return label
      const t = title ? ` title="${esc(title)}"` : ""
      return `<a href="${esc(href)}"${t} style="color:#15803D">${label}</a>`
    },
    image({ href, title, text }) {
      if (!/^https:/i.test(href)) return esc(text)
      const t = title ? ` title="${esc(title)}"` : ""
      return `<img src="${esc(href)}" alt="${esc(text)}"${t} style="max-width:100%;height:auto;border-radius:8px">`
    },
  },
})

export function renderMarkdown(source: string): string {
  return md.parse(source, { async: false })
}

export interface BroadcastEmailInput {
  to: string
  kind: "announcement" | "marketing"
  subject: string
  preheader?: string | null
  bodyMd: string
  ctaLabel?: string | null
  ctaUrl?: string | null
  /**
   * Marketing only. `page`: the web page linked in the footer. `oneClick`:
   * the API URL mail apps POST to (RFC 8058).
   */
  unsubscribe?: { page: string; oneClick: string }
}

/** An admin broadcast: the Markdown body in the Billleaf layout. */
export function broadcastEmail(p: BroadcastEmailInput): EmailMessage {
  const marketing = p.kind === "marketing"
  const why = marketing
    ? "You're getting this because you chose to get product news from Billleaf."
    : "You're getting this service announcement because you have a Billleaf account."
  const unsub = marketing ? p.unsubscribe : undefined
  return renderEmail({
    to: p.to,
    subject: p.subject,
    preheader: p.preheader,
    title: p.subject,
    blocks: [{ html: renderMarkdown(p.bodyMd), text: p.bodyMd }],
    cta:
      p.ctaLabel && p.ctaUrl ? { label: p.ctaLabel, url: p.ctaUrl } : undefined,
    footer: {
      html: `Billleaf<br>${esc(why)}${unsub ? ` <a href="${esc(unsub.page)}" style="color:#5B6B6B">Unsubscribe</a>.` : ""}`,
      text: `Billleaf\n${why}${unsub ? `\nUnsubscribe: ${unsub.page}` : ""}`,
    },
    headers: unsub
      ? {
          "List-Unsubscribe": `<${unsub.oneClick}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        }
      : undefined,
  })
}
