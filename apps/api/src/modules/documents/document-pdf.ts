import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import {
  type Discount,
  discountLabel,
  formatMoney,
  type PartySnapshot,
} from "@workspace/contracts"
import PDFDocument from "pdfkit"

import { CJK, cjkFonts, cjkLangFor } from "./cjk-fonts.js"

export interface DocumentPdfData {
  /** "Invoice" | "Quote" | "Receipt" — the document heading. */
  title: string
  number: string | null
  /** Status tag beside the number, e.g. DRAFT, VOID, PAID. */
  stamp?: string | null
  /** Dates and references, shown in a column beside the parties. */
  meta: { label: string; value: string }[]
  issuer: PartySnapshot
  recipient: PartySnapshot
  /** Heading above the recipient block (default "Bill to"). */
  recipientLabel?: string
  currency: string
  locale: string
  /** Receipts: description and amount only (no qty or unit price). */
  amountOnly?: boolean
  /** First line is the item's name; the rest prints as its details. */
  lines: {
    description: string
    quantity: number
    unitPrice: number
    taxRateBps: number
    amount: number
  }[]
  subtotal: number
  /** Shown between Subtotal and Tax when there is one. */
  discount?: Discount | null
  discountTotal?: number
  taxTotal: number
  total: number
  /** Invoices: amount already paid and balance due. */
  amountPaid?: number
  /** Invoices: issued credit notes applied to the balance. */
  amountCredited?: number
  /** Invoices: client credit used (ADR-0029). */
  amountApplied?: number
  /** Label for `amountApplied` (default "Credit applied"). */
  amountAppliedLabel?: string
  /** Quotes: deposit due on acceptance, under the total. */
  deposit?: { label: string; amount: number } | null
  amountDue?: number
  /** Replace the standard Subtotal/Tax/Total block (e.g. receipts). */
  totals?: { label: string; amount: number; bold?: boolean }[]
  /** Invoices with a balance: how to pay (bank accounts, wallets, QR). */
  paymentInstructions?: {
    label: string
    lines: string[]
    qr?: Buffer | null
  }[]
  /**
   * A box under the totals: accept a quote online, or pay an invoice online.
   * Plain portal address (no sign-in token: the PDF may be forwarded).
   */
  online?: { title: string; text: string; url: string } | null
  /** Lines ending without "- " become headings, "- " lines bullets. */
  notes?: string | null
  terms?: string | null
  footer?: string | null
  brandColor?: string | null
  /** PNG or JPEG bytes, drawn top-right. */
  logo?: Buffer | null
}

export const INK = "#142B2B"
export const MUTED = "#5B6B6B"
export const RULE = "#DDE5E2"

// ── Fonts ────────────────────────────────────────────────────────────────
// Noto Sans (Latin, Greek, Cyrillic, Vietnamese) + Thai + Myanmar, OFL-1.1.
// apps/api/assets/fonts, resolved relative to this file in src/ and dist/.
// Chinese/Japanese/Korean ("cjk") are fetched on first use: see cjk-fonts.ts.
type Script = "base" | "thai" | "myanmar" | "cjk"
const FONT_DIR = fileURLToPath(
  new URL("../../../assets/fonts/", import.meta.url)
)
const FONT_FILES: Record<
  Exclude<Script, "cjk">,
  { regular: string; bold: string }
> = {
  base: { regular: "NotoSans_400Regular.ttf", bold: "NotoSans_700Bold.ttf" },
  thai: {
    regular: "NotoSansThai_400Regular.ttf",
    bold: "NotoSansThai_700Bold.ttf",
  },
  myanmar: {
    regular: "NotoSansMyanmar_400Regular.ttf",
    bold: "NotoSansMyanmar_700Bold.ttf",
  },
}
let fontCache: Record<string, Buffer> | null = null
function fonts(): Record<string, Buffer> {
  if (!fontCache) {
    fontCache = {}
    for (const [script, f] of Object.entries(FONT_FILES)) {
      fontCache[`${script}`] = readFileSync(FONT_DIR + f.regular)
      fontCache[`${script}-bold`] = readFileSync(FONT_DIR + f.bold)
    }
  }
  return fontCache
}

/**
 * The CJK fonts a document's text needs (looked up from all its strings),
 * or null when it has none or they can't be fetched.
 */
export async function cjkFontsFor(data: unknown, locale?: string) {
  const text = JSON.stringify(data, (_k, v: unknown) =>
    Buffer.isBuffer(v) ||
    (v && typeof v === "object" && (v as { type?: string }).type === "Buffer")
      ? undefined
      : v
  )
  const lang = cjkLangFor(text ?? "", locale)
  return lang ? cjkFonts(lang) : null
}

const THAI = /[฀-๿]/
const MYANMAR = /[က-႟ꧠ-꧿ꩠ-ꩿ]/
// Characters that belong to whichever script surrounds them.
const NEUTRAL = /[\s\d.,:;!?'"()[\]{}\-–—/\\&@#%+*=<>|·•]/

function scriptOf(ch: string): Script | null {
  if (CJK.test(ch)) return "cjk"
  if (THAI.test(ch)) return "thai"
  if (MYANMAR.test(ch)) return "myanmar"
  if (NEUTRAL.test(ch)) return null
  return "base"
}

/** Split text into runs of a single script (neutral chars join the current run). */
export function scriptRuns(text: string): { script: Script; text: string }[] {
  const runs: { script: Script; text: string }[] = []
  for (const ch of text) {
    const s = scriptOf(ch) ?? runs[runs.length - 1]?.script ?? "base"
    const last = runs[runs.length - 1]
    if (last && last.script === s) last.text += ch
    else runs.push({ script: s, text: ch })
  }
  return runs
}

/** fontkit takes an object to switch features off (the types say array). */
const NO_LIGATURES = {
  liga: false,
  clig: false,
} as unknown as PDFKit.Mixins.OpenTypeFeatures[]

export type WriteStyle = { bold?: boolean; size?: number; color?: string }

/**
 * A4 document with the Unicode fonts registered and a script-aware `write`
 * (switches font per Latin/Thai/Myanmar run so mixed text renders).
 */
export function createPdf(
  title: string,
  opts: {
    bufferPages?: boolean
    /** Chinese/Japanese/Korean fonts (see `cjkFontsFor`); null = none. */
    cjk?: { regular: Buffer; bold: Buffer } | null
  } = {}
) {
  const doc = new PDFDocument({
    size: "A4",
    margin: 50,
    info: { Title: title },
    bufferPages: opts.bufferPages ?? false,
  })
  for (const [name, data] of Object.entries(fonts()))
    doc.registerFont(name, data)
  if (opts.cjk) {
    doc.registerFont("cjk", opts.cjk.regular)
    doc.registerFont("cjk-bold", opts.cjk.bold)
  }
  // Without CJK fonts those runs fall back to the base font (boxes).
  const has = (s: Script) => s !== "cjk" || Boolean(opts.cjk)
  const chunks: Buffer[] = []
  doc.on("data", (c: Buffer) => chunks.push(c))
  const done = new Promise<Buffer>((resolve) =>
    doc.on("end", () => resolve(Buffer.concat(chunks)))
  )

  type TextOpts = PDFKit.Mixins.TextOptions
  /** Write text, switching font per script run. Omit x/y to continue the flow. */
  const write = (
    text: string,
    x: number | undefined,
    y: number | undefined,
    opts: TextOpts = {},
    style: WriteStyle = {}
  ) => {
    if (style.size) doc.fontSize(style.size)
    if (style.color) doc.fillColor(style.color)
    const runs = scriptRuns(text)
    const font = (s: Script) => {
      const f = has(s) ? s : "base"
      return style.bold ? `${f}-bold` : f
    }
    // Latin ligatures ("fi", "fl") would map to one character in the text
    // layer, so search and copy lose a letter ("verifcation"). Thai and
    // Myanmar keep their shaping features.
    const shaped = (s: Script, o: TextOpts): TextOpts =>
      s === "base" ? { ...o, features: NO_LIGATURES } : o
    if (runs.length <= 1) {
      const s = runs[0]?.script ?? "base"
      doc.font(font(s))
      if (x === undefined) doc.text(text, shaped(s, opts))
      else doc.text(text, x, y, shaped(s, opts))
      return
    }
    runs.forEach((r, i) => {
      doc.font(font(r.script))
      const continued = i < runs.length - 1 || Boolean(opts.continued)
      if (i === 0 && x !== undefined)
        doc.text(r.text, x, y, shaped(r.script, { ...opts, continued }))
      else doc.text(r.text, shaped(r.script, { ...opts, continued }))
    })
  }
  const heightOf = (text: string, w: number) => {
    const scripts = new Set(scriptRuns(text).map((r) => r.script))
    doc.font(
      scripts.has("myanmar") || scripts.has("thai")
        ? "myanmar"
        : scripts.has("cjk") && has("cjk")
          ? "cjk"
          : "base"
    )
    return doc.heightOfString(text, { width: w })
  }
  const left = doc.page.margins.left
  const width = doc.page.width - left - doc.page.margins.right
  return { doc, done, write, heightOf, left, width }
}

// ── Layout helpers (pure, unit-tested) ──────────────────────────────────

/** An item's name (first line) and its details (the rest, dashes as bullets). */
export function splitDescription(description: string): {
  name: string
  details: string[]
} {
  const [first = "", ...rest] = description.split(/\r?\n/)
  const lines = rest.map((l) => l.trim()).filter(Boolean)
  const dash = /^[-*•]\s+/
  const details =
    lines.length === 1
      ? [lines[0]!.replace(dash, "")]
      : lines.map((l) => (dash.test(l) ? `• ${l.replace(dash, "")}` : l))
  return { name: first.trim(), details }
}

export type TextBlock =
  | { kind: "heading"; text: string }
  | { kind: "bullet"; text: string }
  | { kind: "text"; text: string }

/**
 * Notes and terms as groups of blocks. A short line followed by "- " lines
 * is a heading ("1. Payment terms", "Not included"); "- ", "* " and "• "
 * lines are bullets; a blank line or a heading starts a new group.
 */
export function parseRichText(text: string): TextBlock[][] {
  const lines = text.replace(/\r\n/g, "\n").split("\n")
  const bullet = /^\s*[-*•]\s+/
  const groups: TextBlock[][] = []
  let cur: TextBlock[] = []
  const flush = () => {
    if (cur.length) groups.push(cur)
    cur = []
  }
  lines.forEach((raw, i) => {
    const line = raw.trim()
    if (!line) return flush()
    if (bullet.test(raw)) {
      cur.push({ kind: "bullet", text: line.replace(bullet, "") })
      return
    }
    const next = lines.slice(i + 1).find((l) => l.trim())
    const heading =
      next !== undefined &&
      bullet.test(next) &&
      line.length <= 80 &&
      !line.endsWith(".")
    if (heading) {
      flush()
      cur.push({ kind: "heading", text: line })
    } else cur.push({ kind: "text", text: line })
  })
  flush()
  return groups
}

/** Where the standard English name is longer than people write it. */
const SHORT_REGION_NAMES: Record<string, string> = {
  MM: "Myanmar",
  HK: "Hong Kong",
  MO: "Macao",
}

/** A trailing two-letter country code ("MM") as its name ("Myanmar"). */
export function displayAddress(lines: string[], locale: string): string[] {
  return lines.map((l, i) => {
    if (i !== lines.length - 1 || !/^[A-Z]{2}$/.test(l)) return l
    if (SHORT_REGION_NAMES[l]) return SHORT_REGION_NAMES[l]
    try {
      return (
        new Intl.DisplayNames([locale, "en"], { type: "region" }).of(l) ?? l
      )
    } catch {
      return l
    }
  })
}

const STAMP_TONES: Record<string, { color: string; border: string }> = {
  PAID: { color: "#15803D", border: "#9FD5B1" },
  DRAFT: { color: MUTED, border: "#C9D1CE" },
}
const DANGER = { color: "#B42318", border: "#F1B5AE" }
const SHADE = "#F3F6F5"
const LABEL = "#7A8785"
const sentence = (s: string) =>
  s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()

/**
 * Render a quote/invoice/receipt/credit note as an A4 PDF with embedded
 * Unicode fonts (so Thai/Burmese/Vietnamese names render) and the
 * workspace logo. Footer and page numbers go on every page.
 */
export async function renderDocumentPdf(d: DocumentPdfData): Promise<Buffer> {
  const cjk = await cjkFontsFor(d, d.locale)
  const { doc, done, write, heightOf, left, width } = createPdf(
    `${d.title} ${d.number ?? ""}`.trim(),
    { cjk, bufferPages: true }
  )
  type TextOpts = PDFKit.Mixins.TextOptions
  const TOP = 50
  const BOTTOM = doc.page.height - 76
  let y = TOP
  /** Start a new page unless `h` more points fit on this one. */
  const ensure = (h: number) => {
    if (y + h <= BOTTOM) return false
    doc.addPage()
    y = TOP
    return true
  }
  const measure = (text: string, w: number, size: number) => {
    doc.fontSize(size)
    return heightOf(text, w)
  }
  const rule = (yy: number, color = RULE, x = left, w = width, lw = 0.6) =>
    doc
      .moveTo(x, yy)
      .lineTo(x + w, yy)
      .lineWidth(lw)
      .strokeColor(color)
      .stroke()

  const accent = d.brandColor ?? INK
  const money = (amount: number) => {
    try {
      return formatMoney({ amount, currency: d.currency }, d.locale)
    } catch {
      return formatMoney({ amount, currency: d.currency })
    }
  }

  // ── Header: title, number and status tag; logo on the right ──────────
  write(d.title, left, 46, {}, { bold: true, size: 20, color: accent })
  const numberText = d.number ?? "Not numbered yet"
  write(numberText, left, 74, {}, { size: 9.5, color: MUTED })
  if (d.stamp) {
    const tone = STAMP_TONES[d.stamp.toUpperCase()] ?? DANGER
    const label = sentence(d.stamp)
    doc.font("base").fontSize(9.5)
    const x = left + doc.widthOfString(numberText) + 8
    doc.font("base-bold").fontSize(7)
    const w = doc.widthOfString(label) + 10
    doc
      .roundedRect(x, 74.5, w, 12, 3)
      .lineWidth(0.7)
      .strokeColor(tone.border)
      .stroke()
    write(label, x + 5, 77, {}, { bold: true, size: 7, color: tone.color })
  }
  if (d.logo) {
    try {
      doc.image(d.logo, left + width - 120, 42, {
        fit: [120, 48],
        align: "right",
      })
    } catch {
      // Unsupported/corrupt image: render the document without it.
    }
  }

  // ── Parties and details, three columns ───────────────────────────────
  const gap = 20
  const colW = (width - gap * 2) / 3
  const partyTop = 116
  const label = (text: string, x: number, yy: number) =>
    write(text, x, yy, {}, { size: 7.5, color: LABEL })
  const party = (heading: string, p: PartySnapshot, x: number) => {
    label(heading, x, partyTop)
    write(
      p.legalName || p.name,
      x,
      partyTop + 12,
      { width: colW },
      { bold: true, size: 10, color: INK }
    )
    let yy = doc.y + 2
    for (const line of [
      ...displayAddress(p.addressLines, d.locale),
      p.email,
      p.phone,
      p.taxId ? `Tax ID ${p.taxId}` : null,
    ]) {
      if (!line) continue
      write(line, x, yy, { width: colW }, { size: 8.5, color: INK })
      yy = doc.y + 1
    }
    return yy
  }
  const y1 = party("From", d.issuer, left)
  const y2 = party(
    d.recipientLabel ?? "Bill to",
    d.recipient,
    left + colW + gap
  )
  const metaX = left + (colW + gap) * 2
  let y3 = partyTop
  if (d.meta.length) {
    label("Details", metaX, partyTop)
    y3 = partyTop + 13
    for (const m of d.meta) {
      write(m.label, metaX, y3, { width: colW }, { size: 8.5, color: MUTED })
      write(
        m.value,
        metaX,
        y3,
        { width: colW, align: "right" },
        { size: 8.5, color: INK }
      )
      y3 += 14
    }
  }
  y = Math.max(y1, y2, y3) + 26

  // ── Line items ───────────────────────────────────────────────────────
  const showTax = !d.amountOnly && d.lines.some((l) => l.taxRateBps > 0)
  const shares = d.amountOnly
    ? { desc: 0.74, qty: 0, price: 0, tax: 0, amt: 0.26 }
    : showTax
      ? { desc: 0.44, qty: 0.07, price: 0.18, tax: 0.1, amt: 0.21 }
      : { desc: 0.5, qty: 0.08, price: 0.21, tax: 0, amt: 0.21 }
  const colX = {
    desc: left,
    qty: left + width * shares.desc,
    price: left + width * (shares.desc + shares.qty),
    tax: left + width * (shares.desc + shares.qty + shares.price),
    amt: left + width * (1 - shares.amt),
  }
  const descW = width * shares.desc - 14
  const right = (share: number): TextOpts => ({
    width: width * share,
    align: "right",
  })
  const tableHeader = () => {
    const s = { bold: true, size: 7.5, color: LABEL }
    write("Description", colX.desc, y, {}, s)
    if (!d.amountOnly) {
      write("Qty", colX.qty, y, right(shares.qty), s)
      write("Unit price", colX.price, y, right(shares.price), s)
    }
    if (showTax) write("Tax", colX.tax, y, right(shares.tax), s)
    write("Amount", colX.amt, y, right(shares.amt), s)
    rule(y + 13, INK, left, width, 0.8)
    y += 22
  }
  tableHeader()
  for (const l of d.lines) {
    const { name, details } = splitDescription(l.description)
    const detail = details.join("\n")
    const h =
      measure(name || " ", descW, 9.5) +
      (detail ? measure(detail, descW, 8.5) + 2 : 0)
    if (ensure(h + 18)) tableHeader()
    const cell = { size: 9, color: INK }
    write(
      name,
      colX.desc,
      y,
      { width: descW },
      { ...cell, bold: true, size: 9.5 }
    )
    if (detail)
      write(
        detail,
        colX.desc,
        doc.y + 2,
        { width: descW },
        { size: 8.5, color: MUTED }
      )
    if (!d.amountOnly) {
      write(String(l.quantity), colX.qty, y + 0.5, right(shares.qty), cell)
      write(money(l.unitPrice), colX.price, y + 0.5, right(shares.price), cell)
    }
    if (showTax)
      write(
        l.taxRateBps ? `${l.taxRateBps / 100}%` : "—",
        colX.tax,
        y + 0.5,
        right(shares.tax),
        cell
      )
    write(money(l.amount), colX.amt, y + 0.5, right(shares.amt), cell)
    y += Math.max(h, 12) + 9
    rule(y)
    y += 10
  }

  // ── Totals ───────────────────────────────────────────────────────────
  type Row = {
    label: string
    value: string
    kind?: "bold" | "grand" | "shaded"
  }
  const rows: Row[] = []
  if (d.totals) {
    for (const t of d.totals)
      rows.push({
        label: t.label,
        value: money(t.amount),
        kind: t.bold ? "grand" : undefined,
      })
  } else {
    rows.push({ label: "Subtotal", value: money(d.subtotal) })
    if (d.discountTotal) {
      const pct = d.discount ? discountLabel(d.discount) : null
      rows.push({
        label: pct ? `Discount (${pct})` : "Discount",
        value: `−${money(d.discountTotal)}`,
      })
    }
    if (d.taxTotal > 0 || showTax)
      rows.push({ label: "Tax", value: money(d.taxTotal) })
    const deductions: Row[] = (
      [
        ["Paid", d.amountPaid],
        ["Credited", d.amountCredited],
        [d.amountAppliedLabel ?? "Credit applied", d.amountApplied],
      ] as [string, number | undefined][]
    )
      .filter((r): r is [string, number] => (r[1] ?? 0) > 0)
      .map(([label, amount]) => ({ label, value: `−${money(amount)}` }))
    if (d.amountDue === undefined) {
      rows.push({ label: "Total", value: money(d.total), kind: "grand" })
    } else if (!deductions.length) {
      rows.push({
        label: "Amount due",
        value: money(d.amountDue),
        kind: "grand",
      })
    } else {
      rows.push({ label: "Total", value: money(d.total), kind: "bold" })
      rows.push(...deductions)
      rows.push({
        label: "Amount due",
        value: money(d.amountDue),
        kind: "grand",
      })
    }
    if (d.deposit && d.deposit.amount > 0)
      rows.push({
        label: d.deposit.label,
        value: money(d.deposit.amount),
        kind: "shaded",
      })
  }
  const totW = Math.min(width * 0.46, 250)
  const totX = left + width - totW
  ensure(rows.length * 20 + 16)
  y += 2
  for (const r of rows) {
    if (r.kind === "grand") {
      rule(y, INK, totX, totW, 0.8)
      y += 8
      write(
        r.label,
        totX,
        y,
        { width: totW },
        { bold: true, size: 11.5, color: INK }
      )
      write(
        r.value,
        totX,
        y,
        { width: totW, align: "right" },
        { bold: true, size: 11.5, color: INK }
      )
      y += 22
    } else if (r.kind === "shaded") {
      doc.roundedRect(totX, y, totW, 22, 4).fillColor(SHADE).fill()
      write(
        r.label,
        totX + 8,
        y + 6.5,
        { width: totW - 16 },
        { size: 8.5, color: INK }
      )
      write(
        r.value,
        totX + 8,
        y + 6.5,
        { width: totW - 16, align: "right" },
        { bold: true, size: 8.5, color: INK }
      )
      y += 28
    } else {
      const bold = r.kind === "bold"
      write(
        r.label,
        totX,
        y,
        { width: totW },
        { bold, size: 9, color: bold ? INK : MUTED }
      )
      write(
        r.value,
        totX,
        y,
        { width: totW, align: "right" },
        { bold, size: 9, color: INK }
      )
      y += 16
    }
  }
  y += 10

  // ── Box: how to pay (invoices) or accept online (quotes) ─────────────
  const accounts = d.paymentInstructions ?? []
  if (accounts.length || d.online) {
    const pad = 12
    const QR = 64
    const inner = width - pad * 2
    const title = accounts.length ? "How to pay" : d.online!.title
    // Measure first, so the box can be drawn behind the text.
    const blockH = (m: (typeof accounts)[number]) => {
      const tw = m.qr ? inner - QR - 12 : inner
      const textH =
        measure(m.label, tw, 9) +
        m.lines.reduce((s, l) => s + measure(l, tw, 8.5) + 1, 2)
      return Math.max(textH, m.qr ? QR : 0)
    }
    const onlineLine = d.online
      ? accounts.length
        ? `${d.online.text} ${d.online.url}`
        : d.online.text
      : null
    let h = pad * 2 + measure(title, inner, 9.5) + 4
    for (const m of accounts) h += blockH(m) + 8
    if (onlineLine)
      h += measure(onlineLine, inner, 8.5) + (accounts.length ? 2 : 14)
    if (h > BOTTOM - TOP) h = BOTTOM - TOP // very long: let it run
    ensure(h)
    const top = y
    doc
      .roundedRect(left, top, width, h, 6)
      .lineWidth(0.7)
      .strokeColor(RULE)
      .stroke()
    let yy = top + pad
    write(
      title,
      left + pad,
      yy,
      { width: inner },
      { bold: true, size: 9.5, color: INK }
    )
    yy = doc.y + 4
    for (const m of accounts) {
      const tw = m.qr ? inner - QR - 12 : inner
      const bt = yy
      write(
        m.label,
        left + pad,
        yy,
        { width: tw },
        { bold: true, size: 9, color: INK }
      )
      yy = doc.y + 2
      for (const l of m.lines) {
        write(l, left + pad, yy, { width: tw }, { size: 8.5, color: MUTED })
        yy = doc.y + 1
      }
      if (m.qr) {
        try {
          doc.image(m.qr, left + pad + inner - QR, bt, { fit: [QR, QR] })
          yy = Math.max(yy, bt + QR)
        } catch {
          // Unsupported image: the text instructions still show.
        }
      }
      yy += 8
    }
    if (d.online && onlineLine) {
      if (accounts.length) {
        write(
          `${d.online.text} `,
          left + pad,
          yy,
          { width: inner, continued: true },
          { size: 8.5, color: MUTED }
        )
        write(
          d.online.url,
          undefined,
          undefined,
          { link: d.online.url },
          { size: 8.5, color: accent }
        )
      } else {
        write(
          onlineLine,
          left + pad,
          yy,
          { width: inner },
          { size: 8.5, color: MUTED }
        )
        write(
          d.online.url,
          left + pad,
          doc.y + 3,
          { width: inner, link: d.online.url },
          { size: 9, color: accent }
        )
      }
    }
    y = top + h + 22
  }

  // ── Notes and terms ──────────────────────────────────────────────────
  const BULLET = 10
  const groupHeight = (g: TextBlock[], w: number) =>
    g.reduce(
      (s, b) =>
        s +
        (b.kind === "heading"
          ? measure(b.text, w, 9.5) + 3
          : measure(b.text, b.kind === "bullet" ? w - BULLET : w, 9) + 2),
      0
    )
  const drawGroup = (g: TextBlock[], x: number, w: number, startY: number) => {
    let yy = startY
    for (const b of g) {
      if (b.kind === "heading") {
        write(
          b.text,
          x,
          yy,
          { width: w },
          { bold: true, size: 9.5, color: INK }
        )
        yy = doc.y + 3
      } else if (b.kind === "bullet") {
        write("•", x + 1, yy, {}, { size: 9, color: MUTED })
        write(
          b.text,
          x + BULLET,
          yy,
          { width: w - BULLET },
          { size: 9, color: INK }
        )
        yy = doc.y + 2
      } else {
        write(b.text, x, yy, { width: w }, { size: 9, color: INK })
        yy = doc.y + 2
      }
    }
    return yy
  }
  const section = (heading: string, text: string, twoColumns: boolean) => {
    const groups = parseRichText(text)
    if (!groups.length) return
    const headH = 20
    ensure(headH + groupHeight(groups[0]!, width) + 10)
    write(heading, left, y, {}, { bold: true, size: 7.5, color: LABEL })
    rule(y + 12)
    y += headH
    const GROUP_GAP = 9
    if (twoColumns && groups.length > 1) {
      const cw = (width - 24) / 2
      const hs = groups.map((g) => groupHeight(g, cw) + GROUP_GAP)
      const total = hs.reduce((a, b) => a + b, 0)
      let split = 0
      for (
        let acc = 0;
        split < groups.length && acc + hs[split]! / 2 < total / 2;
        split++
      )
        acc += hs[split]!
      split = Math.max(1, split)
      const colH = Math.max(
        hs.slice(0, split).reduce((a, b) => a + b, 0),
        hs.slice(split).reduce((a, b) => a + b, 0)
      )
      if (colH <= BOTTOM - TOP) {
        ensure(colH)
        let ya = y
        let yb = y
        groups.forEach((g, i) => {
          if (i < split) ya = drawGroup(g, left, cw, ya) + GROUP_GAP
          else yb = drawGroup(g, left + cw + 24, cw, yb) + GROUP_GAP
        })
        y = Math.max(ya, yb) + 12
        return
      }
    }
    for (const g of groups) {
      const gh = groupHeight(g, width)
      if (gh <= BOTTOM - TOP) ensure(gh)
      y = drawGroup(g, left, width, y) + GROUP_GAP
      if (y > BOTTOM) {
        doc.addPage()
        y = TOP
      }
    }
    y += 12
  }
  if (d.notes) section("Notes", d.notes, false)
  if (d.terms) section("Terms", d.terms, true)

  // ── Footer and page numbers on every page ────────────────────────────
  const range = doc.bufferedPageRange()
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i)
    const bottomMargin = doc.page.margins.bottom
    doc.page.margins.bottom = 0 // writing below the margin must not add pages
    const fy = doc.page.height - 56
    rule(fy - 8)
    const pageLabel =
      range.count > 1 ? `Page ${i - range.start + 1} of ${range.count}` : ""
    if (d.footer)
      write(
        d.footer,
        left,
        fy,
        { width: width - 80, lineBreak: true },
        { size: 7.5, color: LABEL }
      )
    if (pageLabel)
      write(
        pageLabel,
        left,
        fy,
        { width, align: "right" },
        { size: 7.5, color: LABEL }
      )
    doc.page.margins.bottom = bottomMargin
  }

  doc.end()
  return done
}
