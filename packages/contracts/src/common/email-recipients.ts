import { z } from "zod"

/** Most addresses one email can copy in, per field. */
export const MAX_CC = 5
export const MAX_BCC = 5

const key = (s: string) => s.trim().toLowerCase()

/** Drop repeats (ignoring case), keeping the first spelling. */
export function uniqueEmails(list: readonly string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of list) {
    const e = raw.trim()
    if (!e || seen.has(key(e))) continue
    seen.add(key(e))
    out.push(e)
  }
  return out
}

const emailList = (max: number) =>
  z
    .array(z.email().max(254))
    .max(max, `Up to ${max} addresses`)
    .transform(uniqueEmails)

/** Copied-in addresses (Cc); every recipient sees them. */
export const ccEmailsSchema = emailList(MAX_CC)
/** Hidden copies (Bcc); recipients don't see them. */
export const bccEmailsSchema = emailList(MAX_BCC)

/**
 * Splits what someone typed ("a@x.com, b@y.com; c@z.com") into addresses.
 * Validation stays with the schemas above.
 */
export function splitEmails(text: string): string[] {
  return uniqueEmails(text.split(/[\s,;]+/))
}

export interface EmailRecipients {
  to: string
  cc: string[]
  bcc: string[]
}

/**
 * Final To/Cc/Bcc: each address once, To first, then Cc, then Bcc
 * (so the main recipient is never also copied, and a Cc isn't also hidden).
 */
export function normalizeRecipients(r: {
  to: string
  cc?: readonly string[] | null
  bcc?: readonly string[] | null
}): EmailRecipients {
  const to = r.to.trim()
  const cc = uniqueEmails(r.cc ?? []).filter((e) => key(e) !== key(to))
  const taken = new Set([key(to), ...cc.map(key)])
  const bcc = uniqueEmails(r.bcc ?? []).filter((e) => !taken.has(key(e)))
  return { to, cc, bcc }
}
