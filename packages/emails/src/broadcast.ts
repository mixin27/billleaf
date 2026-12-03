import { Marked } from "marked"

import { type EmailMessage, esc, layout } from "./index.js"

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
  const footer =
    p.kind === "marketing"
      ? `<p style="font-size:12px;color:#5b6b6b;margin-top:32px">You're getting this because you chose to get product news from Billleaf.${p.unsubscribe ? ` <a href="${esc(p.unsubscribe.page)}" style="color:#5b6b6b">Unsubscribe</a>.` : ""}</p>`
      : `<p style="font-size:12px;color:#5b6b6b;margin-top:32px">You're getting this service announcement because you have a Billleaf account.</p>`
  const cta =
    p.ctaLabel && p.ctaUrl ? { label: p.ctaLabel, url: p.ctaUrl } : undefined
  const html = layout(p.subject, renderMarkdown(p.bodyMd), cta, {
    preheader: p.preheader,
    footerHtml: footer,
  })
  const text = [
    p.bodyMd,
    cta ? `${cta.label}: ${cta.url}` : "",
    p.kind === "marketing" && p.unsubscribe
      ? `Unsubscribe: ${p.unsubscribe.page}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n")
  return {
    to: p.to,
    subject: p.subject,
    html,
    text,
    headers:
      p.kind === "marketing" && p.unsubscribe
        ? {
            "List-Unsubscribe": `<${p.unsubscribe.oneClick}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          }
        : undefined,
  }
}
