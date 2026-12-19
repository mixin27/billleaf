/**
 * The one email layout. Every template describes its email as an
 * `EmailSpec` (heading, short paragraphs, a summary of key figures, one
 * button) and `renderEmail` turns it into matching HTML and plain text.
 *
 * Two senders: emails a business sends its clients carry the business's
 * name (and logo with custom branding), its sign-off and contact line;
 * account emails carry the Billleaf wordmark.
 */
export interface EmailAttachment {
  filename: string
  /** Base64 so the message stays JSON-serialisable in the job queue. */
  contentBase64: string
  contentType: string
  /** Set to show the file inline (`<img src="cid:…">`) instead of attached. */
  cid?: string
}

export interface EmailMessage {
  to: string
  /** Copied in; every recipient sees these. */
  cc?: string[]
  /** Hidden copies. */
  bcc?: string[]
  /** Display name for the From address ("Studio Lin via Billleaf"). */
  fromName?: string
  subject: string
  html: string
  text: string
  replyTo?: string
  attachments?: EmailAttachment[]
  /** Extra headers (List-Unsubscribe on marketing email). */
  headers?: Record<string, string>
}

/** The business a client email is sent for. */
export interface EmailBusiness {
  name: string
  email?: string | null
  phone?: string | null
  /** PNG/JPEG shown at the top (custom branding only). */
  logo?: { filename: string; contentBase64: string; contentType: string } | null
  /** "Sent with Billleaf" in the footer (no custom branding). */
  credit?: boolean
}

export type EmailBlock =
  | { p: string }
  /** Ruled label/value rows; `big` sets the key figure larger. */
  | { summary: { label: string; value: string; big?: boolean }[] }
  | { list: string[]; title?: string }
  /** Someone else's words: a note, a reason, a testimonial. */
  | { quote: string }
  /** Pre-rendered HTML (broadcast Markdown) with its plain-text twin. */
  | { html: string; text: string }

export interface EmailSpec {
  to: string
  cc?: string[]
  bcc?: string[]
  subject: string
  /** Inbox preview text, hidden in the email itself. */
  preheader?: string | null
  /** Client emails: sent for this business. Omit for account emails. */
  business?: EmailBusiness
  replyTo?: string | null
  title: string
  /** "Hi Aung," / "Hello," (client emails), "Hi Kyaw," (account). */
  greeting?: string | null
  /** The sender's own note, shown first as plain text. */
  message?: string | null
  blocks?: EmailBlock[]
  cta?: { label: string; url: string }
  /** Small print under the button. */
  note?: string | null
  /** Client emails: "Thank you, <business>". Default true. */
  signoff?: boolean
  /** Why the recipient got it (footer). */
  reason?: string
  /** Replaces the footer (HTML + text), e.g. an unsubscribe line. */
  footer?: { html: string; text: string }
  attachments?: EmailAttachment[]
  headers?: Record<string, string>
}

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** "Hi Aung," from a full name; "Hello," without one. */
export function greetingFor(name?: string | null) {
  const first = name?.trim().split(/\s+/)[0]
  return first ? `Hi ${first},` : "Hello,"
}

const INK = "#142B2B"
const MUTED = "#5B6B6B"
const LINE = "#E3E8E6"
const SHADE = "#F3F6F5"
const PAGE = "#F5F7F6"
const FONT = `-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`
const LOGO_CID = "business-logo"

const DARK_STYLES = `<style>
:root{color-scheme:light dark;supported-color-schemes:light dark}
@media (prefers-color-scheme: dark){
body,.em-body{background:#0B1414!important}
.em-card{background:#142121!important;border-color:#2A3A38!important;color:#E6EEEC!important}
.em-card h1,.em-ink{color:#E6EEEC!important}
.em-muted,.em-foot{color:#A3B3B0!important}
.em-muted a,.em-foot a{color:#A3B3B0!important}
.em-rule td{border-color:#2A3A38!important}
.em-shade{background:#1C2B29!important;color:#E6EEEC!important}
.logo-light{display:none!important;max-height:0!important}
.logo-dark{display:block!important;max-height:none!important}
a.em-btn{background:#E6EEEC!important;color:#0F1A1A!important}
}
</style>`

/** The Billleaf wordmark (served by the web app), or plain text without it. */
function billleafHeader() {
  const web = process.env.WEB_URL?.replace(/\/$/, "")
  const name = `<p class="em-ink" style="font-weight:700;font-size:17px;margin:0 0 28px;color:${INK}">billleaf</p>`
  if (!web) return name
  const img = (file: string, cls: string, extra = "") =>
    `<img class="${cls}" src="${esc(web)}/brand/${file}" width="92" height="28" alt="billleaf" style="display:block;border:0;height:28px;width:92px;font-weight:700;font-size:17px;color:${INK}${extra}">`
  return `<div style="margin:0 0 28px">${img("email-logo.png", "logo-light")}<!--[if !mso]><!-->${img("email-logo-dark.png", "logo-dark", ";display:none;max-height:0;overflow:hidden")}<!--<![endif]--></div>`
}

function businessHeader(b: EmailBusiness) {
  const name = `<span class="em-ink" style="font-weight:600;font-size:16px;color:${INK}">${esc(b.name)}</span>`
  if (!b.logo) return `<p style="margin:0 0 28px">${name}</p>`
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 28px"><tr><td style="padding-right:10px;vertical-align:middle"><img src="cid:${LOGO_CID}" alt="" height="32" style="display:block;border:0;height:32px;width:auto;max-width:160px"></td><td style="vertical-align:middle">${name}</td></tr></table>`
}

function blockHtml(b: EmailBlock): string {
  if ("p" in b) return `<p style="margin:0 0 14px">${esc(b.p)}</p>`
  if ("quote" in b)
    return `<div class="em-shade" style="background:${SHADE};border-radius:8px;padding:12px 14px;margin:0 0 14px;white-space:pre-line">${esc(b.quote)}</div>`
  if ("list" in b)
    return `${b.title ? `<p style="margin:20px 0 6px;font-weight:600;font-size:14px">${esc(b.title)}</p>` : ""}<ul style="margin:0 0 14px;padding-left:18px;font-size:14px">${b.list.map((l) => `<li style="margin:2px 0">${esc(l)}</li>`).join("")}</ul>`
  if ("summary" in b) {
    const rows = b.summary
      .map((r, i) => {
        const last = i === b.summary.length - 1
        const cell = `padding:10px 0;border-top:1px solid ${LINE};${last ? `border-bottom:1px solid ${LINE};` : ""}`
        return `<tr class="em-rule"><td style="${cell}font-size:14px">${esc(r.label)}</td><td align="right" style="${cell}text-align:right;font-size:${r.big ? "18px" : "14px"};font-weight:${r.big ? 600 : 500}">${esc(r.value)}</td></tr>`
      })
      .join("")
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:20px 0">${rows}</table>`
  }
  return b.html
}

function blockText(b: EmailBlock): string {
  if ("p" in b) return b.p
  if ("quote" in b) return `"${b.quote}"`
  if ("list" in b)
    return `${b.title ? `${b.title}:\n` : ""}${b.list.map((l) => `- ${l}`).join("\n")}`
  if ("summary" in b)
    return b.summary.map((r) => `${r.label}: ${r.value}`).join("\n")
  return b.text
}

/** Turns a spec into the message the worker sends. */
export function renderEmail(s: EmailSpec): EmailMessage {
  const b = s.business
  const signoff = Boolean(b) && s.signoff !== false
  const blocks = s.blocks ?? []

  const header = b ? businessHeader(b) : billleafHeader()
  const greeting = s.greeting
    ? `<p style="margin:0 0 14px">${esc(s.greeting)}</p>`
    : ""
  const message = s.message
    ? `<p style="margin:0 0 14px;white-space:pre-line">${esc(s.message)}</p>`
    : ""
  const cta = s.cta
    ? `<p style="margin:24px 0 8px"><a href="${esc(s.cta.url)}" class="em-btn" style="display:inline-block;background:${INK};color:#FFFFFF;text-decoration:none;font-weight:600;font-size:14px;line-height:20px;padding:12px 22px;border-radius:6px">${esc(s.cta.label)}</a></p><p class="em-muted" style="margin:0;font-size:12px;line-height:1.5;color:${MUTED};word-break:break-all">Or open this link: <a href="${esc(s.cta.url)}" style="color:${MUTED}">${esc(s.cta.url)}</a></p>`
    : ""
  const note = s.note
    ? `<p class="em-muted" style="margin:20px 0 0;font-size:13px;color:${MUTED}">${esc(s.note)}</p>`
    : ""
  const sign = signoff
    ? `<p style="margin:24px 0 0">Thank you,<br>${esc(b!.name)}</p>`
    : ""

  const contact = b
    ? [b.name, b.email, b.phone].filter(Boolean).join(" · ")
    : ""
  const reason =
    s.reason ??
    (b
      ? `You're receiving this because you're a client of ${b.name}.`
      : "You're receiving this because you have a Billleaf account.")
  const footerLines = s.footer
    ? null
    : b
      ? [contact, reason, b.credit ? "Sent with Billleaf" : null]
      : ["Billleaf", reason]
  const footerHtml =
    s.footer?.html ??
    footerLines!
      .filter(Boolean)
      .map((l) => esc(l!))
      .join("<br>")

  const preheader = s.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(s.preheader)}${"&#8199;&#65279;&#847; ".repeat(40)}</div>`
    : ""

  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(s.subject)}</title>${DARK_STYLES}</head><body class="em-body" style="margin:0;padding:0;background:${PAGE}">
${preheader}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAGE}"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td class="em-card" style="background:#FFFFFF;border:1px solid ${LINE};border-radius:12px;padding:36px 32px;font-family:${FONT};font-size:15px;line-height:1.6;color:${INK}">
${header}<h1 style="font-size:20px;line-height:1.3;font-weight:600;margin:0 0 16px;color:${INK}">${esc(s.title)}</h1>
${greeting}${message}${blocks.map(blockHtml).join("")}${cta}${note}${sign}
</td></tr>
<tr><td class="em-foot" style="padding:18px 12px 0;text-align:center;font-family:${FONT};font-size:12px;line-height:1.6;color:${MUTED}">${footerHtml}</td></tr>
</table></td></tr></table></body></html>`

  const text = [
    s.greeting,
    s.message,
    ...blocks.map(blockText),
    s.cta ? `${s.cta.label}: ${s.cta.url}` : null,
    s.note,
    signoff ? `Thank you,\n${b!.name}` : null,
    "--",
    s.footer?.text ?? footerLines!.filter(Boolean).join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n")

  const attachments = [
    ...(b?.logo ? [{ ...b.logo, cid: LOGO_CID }] : []),
    ...(s.attachments ?? []),
  ]
  return {
    to: s.to,
    ...(s.cc?.length ? { cc: s.cc } : {}),
    ...(s.bcc?.length ? { bcc: s.bcc } : {}),
    ...(b ? { fromName: `${b.name} via Billleaf` } : {}),
    subject: s.subject,
    html,
    text,
    ...(s.replyTo ? { replyTo: s.replyTo } : {}),
    ...(attachments.length ? { attachments } : {}),
    ...(s.headers ? { headers: s.headers } : {}),
  }
}
