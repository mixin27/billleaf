/**
 * Email templates. Each describes its email as an `EmailSpec` and
 * `renderEmail` (layout.ts) builds the HTML and plain text, so all emails
 * share one quiet layout: heading, short copy, key figures, one button.
 *
 * Client emails (documents, reminders, portal) are sent for the business:
 * pass `business` and they carry its name, sign-off and contact line.
 */
import {
  type EmailBusiness,
  type EmailMessage,
  esc,
  greetingFor,
  renderEmail,
} from "./layout.js"

export * from "./layout.js"

// ── Account ────────────────────────────────────────────────────

export function verifyEmail(p: {
  to: string
  name: string
  url: string
}): EmailMessage {
  return renderEmail({
    to: p.to,
    subject: "Confirm your email for Billleaf",
    preheader: "One step to finish setting up your account",
    title: "Confirm your email",
    greeting: greetingFor(p.name),
    blocks: [
      {
        p: "Confirm your email address to finish setting up your Billleaf account.",
      },
    ],
    cta: { label: "Confirm email", url: p.url },
    note: "If you didn't create an account, you can ignore this email.",
  })
}

export function resetPasswordEmail(p: {
  to: string
  name: string
  url: string
}): EmailMessage {
  return renderEmail({
    to: p.to,
    subject: "Reset your Billleaf password",
    preheader: "Choose a new password",
    title: "Reset your password",
    greeting: greetingFor(p.name),
    blocks: [{ p: "Use the button below to choose a new password." }],
    cta: { label: "Reset password", url: p.url },
    note: "If you didn't ask for this, ignore this email. Your password won't change.",
  })
}

export function magicLinkEmail(p: { to: string; url: string }): EmailMessage {
  return renderEmail({
    to: p.to,
    subject: "Your Billleaf sign-in link",
    preheader: "The link works once and expires shortly",
    title: "Sign in to Billleaf",
    blocks: [
      {
        p: "Use the button below to sign in. The link works once and expires shortly.",
      },
    ],
    cta: { label: "Sign in", url: p.url },
    note: "If you didn't ask for this, you can ignore this email.",
  })
}

export function invitationEmail(p: {
  to: string
  workspaceName: string
  inviterName: string
  url: string
}): EmailMessage {
  return renderEmail({
    to: p.to,
    subject: `${p.inviterName} invited you to ${p.workspaceName} on Billleaf`,
    preheader: `Join ${p.workspaceName}`,
    title: `Join ${p.workspaceName}`,
    blocks: [
      {
        p: `${p.inviterName} invited you to work with them in ${p.workspaceName} on Billleaf.`,
      },
    ],
    cta: { label: "Accept invitation", url: p.url },
    note: "If you weren't expecting this, you can ignore this email.",
    reason:
      "You're receiving this because someone invited this address to Billleaf.",
  })
}

/** The full data export (CSVs + PDFs) is ready to download. */
export function dataExportReadyEmail(p: {
  to: string
  workspaceName: string
  url: string
  /** Formatted date the link stops working. */
  expires: string
  documents: number
}): EmailMessage {
  return renderEmail({
    to: p.to,
    subject: `Your ${p.workspaceName} export is ready`,
    preheader: `The download link works until ${p.expires}`,
    title: "Your export is ready",
    blocks: [
      {
        p: `Your export of ${p.workspaceName} is ready: every record as a spreadsheet, plus ${p.documents} document PDF${p.documents === 1 ? "" : "s"}.`,
      },
    ],
    cta: { label: "Download ZIP", url: p.url },
    note: `The link works until ${p.expires}. Anyone with it can download the file, so please don't forward this email.`,
  })
}

// ── Client documents (sent for the business) ───────────────────

type DocumentKind = "Invoice" | "Quote" | "Receipt" | "Contract" | "Credit note"

/** A quote, invoice, receipt, contract or credit note, with the PDF attached. */
export function documentEmail(p: {
  to: string
  cc?: string[]
  bcc?: string[]
  kind: DocumentKind
  number: string
  business: EmailBusiness
  /** The recipient's name, for "Hi Aung,". */
  greetingName?: string | null
  /** Formatted amount; for contracts, the contract title. */
  amount: string
  /**
   * Invoice: due date. Quote: valid until. Receipt: paid on.
   * Credit note: the invoice it's against.
   */
  dueOrValid?: string
  message?: string | null
  replyTo?: string | null
  pdf: { filename: string; contentBase64: string }
  /** Signs the recipient into the client portal at this document. */
  portalUrl?: string | null
  /** Invoices: how to pay (one line per account). */
  paymentInstructions?: string[]
}): EmailMessage {
  const n = p.number
  const by = p.business.name
  const d = p.dueOrValid
  const copy: Record<
    DocumentKind,
    {
      subject: string
      preheader: string
      title: string
      intro: string
      summary: { label: string; value: string; big?: boolean }[]
      cta: string
    }
  > = {
    Invoice: {
      subject: `Invoice ${n} from ${by}`,
      preheader: d ? `${p.amount} due ${d}` : `${p.amount} due`,
      title: `Invoice ${n}`,
      intro: `Please find invoice ${n} attached.`,
      summary: [
        { label: "Amount due", value: p.amount, big: true },
        ...(d ? [{ label: "Due date", value: d }] : []),
      ],
      cta: "View invoice",
    },
    Quote: {
      subject: `Quote ${n} from ${by}`,
      preheader: d ? `${p.amount}, valid until ${d}` : p.amount,
      title: `Quote ${n}`,
      intro: `Please find quote ${n} attached. You can review it and accept it online.`,
      summary: [
        { label: "Total", value: p.amount, big: true },
        ...(d ? [{ label: "Valid until", value: d }] : []),
      ],
      cta: "Review quote",
    },
    Contract: {
      subject: `Contract ${n} from ${by}: please review and sign`,
      preheader: p.amount,
      title: "Contract ready to sign",
      intro: `Please review and sign contract ${n} online. A PDF copy is attached for your records.`,
      summary: [
        { label: "Contract", value: p.amount },
        { label: "Number", value: n },
      ],
      cta: "Review and sign",
    },
    Receipt: {
      subject: `Receipt ${n} from ${by}`,
      preheader: `Payment of ${p.amount} received`,
      title: "Payment received",
      intro: "Thank you for your payment. Your receipt is attached.",
      summary: [
        { label: "Amount paid", value: p.amount, big: true },
        ...(d ? [{ label: "Paid on", value: d }] : []),
        { label: "Receipt", value: n },
      ],
      cta: "View your account",
    },
    "Credit note": {
      subject: `Credit note ${n} from ${by}`,
      preheader: d ? `${p.amount} against invoice ${d}` : p.amount,
      title: `Credit note ${n}`,
      intro: d
        ? `Please find credit note ${n} attached. It reduces what you owe on invoice ${d}.`
        : `Please find credit note ${n} attached.`,
      summary: [
        { label: "Credit", value: p.amount, big: true },
        ...(d ? [{ label: "Applies to", value: d }] : []),
      ],
      cta: "View your account",
    },
  }
  const c = copy[p.kind]
  const pay = p.paymentInstructions?.length
  return renderEmail({
    to: p.to,
    cc: p.cc,
    bcc: p.bcc,
    business: p.business,
    replyTo: p.replyTo,
    subject: c.subject,
    preheader: c.preheader,
    title: c.title,
    greeting: greetingFor(p.greetingName),
    message: p.message,
    blocks: [
      { p: c.intro },
      { summary: c.summary },
      ...(pay ? [{ list: p.paymentInstructions!, title: "How to pay" }] : []),
    ],
    cta: p.portalUrl ? { label: c.cta, url: p.portalUrl } : undefined,
    note:
      pay && p.portalUrl
        ? "Paid already? Upload your payment confirmation from the invoice page and we'll match it."
        : null,
    attachments: [{ ...p.pdf, contentType: "application/pdf" }],
  })
}

/** Automatic payment reminder for an unpaid invoice (no attachment). */
export function invoiceReminderEmail(p: {
  to: string
  cc?: string[]
  bcc?: string[]
  business: EmailBusiness
  greetingName?: string | null
  number: string
  /** Formatted amount still due. */
  amountDue: string
  /** Formatted due date. */
  dueDate: string
  /** Days relative to the due date (negative = before). */
  offsetDays: number
  portalUrl: string
  paymentInstructions?: string[]
  replyTo?: string | null
}): EmailMessage {
  const n = p.number
  const days = Math.abs(p.offsetDays)
  const before = p.offsetDays < 0
  const today = p.offsetDays === 0
  return renderEmail({
    to: p.to,
    cc: p.cc,
    bcc: p.bcc,
    business: p.business,
    replyTo: p.replyTo,
    subject: before
      ? `Reminder: invoice ${n} is due on ${p.dueDate}`
      : today
        ? `Invoice ${n} is due today`
        : `Invoice ${n} is overdue`,
    preheader: before
      ? `${p.amountDue} due in ${days} day${days === 1 ? "" : "s"}`
      : today
        ? `${p.amountDue} due today`
        : `${p.amountDue} was due on ${p.dueDate}`,
    title: before
      ? "Payment reminder"
      : today
        ? "Invoice due today"
        : "Payment overdue",
    greeting: greetingFor(p.greetingName),
    blocks: [
      {
        p: before
          ? `This is a reminder that invoice ${n} is due on ${p.dueDate}.`
          : today
            ? `Invoice ${n} is due today.`
            : `Our records show invoice ${n} was due on ${p.dueDate} and is still unpaid. Could you arrange payment, or let us know if there's a problem?`,
      },
      {
        summary: [
          {
            label: before || today ? "Amount due" : "Outstanding",
            value: p.amountDue,
            big: true,
          },
          { label: before || today ? "Due date" : "Was due", value: p.dueDate },
        ],
      },
      ...(p.paymentInstructions?.length
        ? [{ list: p.paymentInstructions, title: "How to pay" }]
        : []),
    ],
    cta: { label: "View invoice", url: p.portalUrl },
    note:
      before || today
        ? "If you've already paid, thank you, and please ignore this email."
        : "If you've already paid, thank you. Upload your payment confirmation from the invoice page so we can match it.",
  })
}

/** The signer's copy of a contract they e-signed in the portal. */
export function signedContractEmail(p: {
  to: string
  business: EmailBusiness
  number: string
  title: string
  signedByName: string
  pdf: { filename: string; contentBase64: string }
}): EmailMessage {
  return renderEmail({
    to: p.to,
    business: p.business,
    subject: `Signed: ${p.title} (${p.number})`,
    preheader: "Your signed copy is attached",
    title: "Contract signed",
    greeting: greetingFor(p.signedByName),
    blocks: [
      {
        p: "Thank you for signing. Your signed copy, with its signature certificate, is attached.",
      },
      {
        summary: [
          { label: "Contract", value: p.title },
          { label: "Number", value: p.number },
          { label: "Signed by", value: p.signedByName },
        ],
      },
    ],
    attachments: [{ ...p.pdf, contentType: "application/pdf" }],
  })
}

// ── Client portal (sent for the business) ──────────────────────

/** Client portal sign-in: one link per client the email belongs to. */
export function portalSignInEmail(p: {
  to: string
  business: EmailBusiness
  links: { clientName: string; url: string }[]
}): EmailMessage {
  const many = p.links.length > 1
  return renderEmail({
    to: p.to,
    business: p.business,
    signoff: false,
    subject: `Your sign-in link for ${p.business.name}`,
    preheader: "Works once, expires in 20 minutes",
    title: "Sign in to your documents",
    blocks: [
      {
        p: `Use the ${many ? "links" : "button"} below to see your quotes, contracts and invoices from ${p.business.name}. ${many ? "Each link works" : "The link works"} once and expires in 20 minutes.`,
      },
      ...(many
        ? [
            {
              html: `<p style="margin:0 0 6px">Your email is on more than one account. Choose one:</p><ul style="margin:0 0 14px;padding-left:18px">${p.links.map((l) => `<li style="margin:6px 0"><a href="${esc(l.url)}" style="color:#142B2B;font-weight:600">${esc(l.clientName)}</a></li>`).join("")}</ul>`,
              text: `Your email is on more than one account:\n${p.links.map((l) => `${l.clientName}: ${l.url}`).join("\n")}`,
            },
          ]
        : []),
    ],
    cta: many ? undefined : { label: "Sign in", url: p.links[0]!.url },
    note: "If you didn't ask for this, you can ignore this email.",
    reason: `You're receiving this because someone asked to sign in to ${p.business.name}'s client portal with this email.`,
  })
}

/** Tells the client their proof of payment wasn't accepted, and why. */
export function paymentProofRejectedEmail(p: {
  to: string
  business: EmailBusiness
  greetingName?: string | null
  invoiceNumber: string
  amount: string
  reason: string
  url: string
}): EmailMessage {
  return renderEmail({
    to: p.to,
    business: p.business,
    subject: `We couldn't confirm your payment for invoice ${p.invoiceNumber}`,
    preheader: `A note from ${p.business.name}`,
    title: "Payment not confirmed",
    greeting: greetingFor(p.greetingName),
    blocks: [
      {
        p: `We couldn't match your payment of ${p.amount} for invoice ${p.invoiceNumber}. Our note:`,
      },
      { quote: p.reason },
      { p: "You can upload a new confirmation from the invoice page." },
    ],
    cta: { label: "Upload confirmation", url: p.url },
  })
}

// ── Activity in the workspace (to the business) ────────────────

/** Tells the business a client responded in the portal. */
export function portalResponseEmail(p: {
  to: string
  clientName: string
  kind: "Quote" | "Contract"
  number: string
  action: "accepted" | "declined" | "signed"
  name: string | null
  reason?: string | null
  url: string
}): EmailMessage {
  const who = p.name ? `${p.name} (${p.clientName})` : p.clientName
  const thing = `${p.kind.toLowerCase()} ${p.number}`
  return renderEmail({
    to: p.to,
    subject: `${p.clientName} ${p.action} ${thing}`,
    preheader: p.name
      ? `${sentence(p.action)} by ${p.name} in the client portal`
      : `${sentence(p.action)} in the client portal`,
    title: `${p.kind} ${p.number} ${p.action}`,
    blocks: [
      {
        p: `${who} ${p.action} ${thing} in the client portal.${p.reason ? " Their reason:" : ""}`,
      },
      ...(p.reason ? [{ quote: p.reason }] : []),
    ],
    cta: { label: `Open ${p.kind.toLowerCase()}`, url: p.url },
  })
}

/** Tells the business a client says they've paid (with a screenshot). */
export function paymentProofSubmittedEmail(p: {
  to: string
  clientName: string
  invoiceNumber: string
  amount: string
  reference?: string | null
  url: string
}): EmailMessage {
  return renderEmail({
    to: p.to,
    subject: `${p.clientName} paid invoice ${p.invoiceNumber}: please confirm`,
    preheader: p.reference ? `${p.amount}, reference ${p.reference}` : p.amount,
    title: "Payment to confirm",
    blocks: [
      {
        p: `${p.clientName} says they paid invoice ${p.invoiceNumber}. Check the screenshot and confirm it to record the payment and send a receipt.`,
      },
      {
        summary: [
          { label: "Amount", value: p.amount, big: true },
          ...(p.reference ? [{ label: "Reference", value: p.reference }] : []),
        ],
      },
    ],
    cta: { label: "Review payment", url: p.url },
  })
}

/** A project reached 80% or 100% of its time or money estimate. */
export function budgetAlertEmail(p: {
  to: string
  workspaceName: string
  projectName: string
  threshold: number
  /** e.g. "34 h of 40 h" or "MMK 850,000 of MMK 1,000,000". */
  used: string
  url: string
}): EmailMessage {
  const over = p.threshold >= 100
  return renderEmail({
    to: p.to,
    subject: over
      ? `${p.projectName} is over its estimate`
      : `${p.projectName} has used ${p.threshold}% of its estimate`,
    preheader: p.used,
    title: over ? "Project over its estimate" : "Project nearing its estimate",
    blocks: [
      {
        p: over
          ? `${p.projectName} in ${p.workspaceName} has reached its estimate.`
          : `${p.projectName} in ${p.workspaceName} has used ${p.threshold}% of its estimate.`,
      },
      { summary: [{ label: "Used", value: p.used, big: true }] },
    ],
    cta: { label: "Open project", url: p.url },
  })
}

/** A webhook endpoint was turned off after failing repeatedly. */
export function webhookDisabledEmail(p: {
  to: string
  workspaceName: string
  url: string
  failures: number
  settingsUrl: string
}): EmailMessage {
  return renderEmail({
    to: p.to,
    subject: "A webhook was turned off",
    preheader: `After ${p.failures} failed deliveries in a row`,
    title: "Webhook turned off",
    blocks: [
      {
        p: `${p.workspaceName}'s webhook to ${p.url} failed ${p.failures} deliveries in a row, so we turned it off. Fix the receiving app, then turn it back on in Settings → Webhooks.`,
      },
    ],
    cta: { label: "Open webhooks", url: p.settingsUrl },
  })
}

/** A member submitted a week of time; sent to the workspace's approvers. */
export function timesheetSubmittedEmail(p: {
  to: string
  workspaceName: string
  memberName: string
  /** e.g. "Nov 9 – Nov 15, 2026". */
  week: string
  /** e.g. "38:30". */
  total: string
  url: string
}): EmailMessage {
  return renderEmail({
    to: p.to,
    subject: `${p.memberName} submitted their timesheet for ${p.week}`,
    preheader: `${p.total} hours to review`,
    title: "Timesheet to review",
    blocks: [
      {
        p: `${p.memberName} submitted their time for ${p.week} in ${p.workspaceName}. Approve it, or send it back with a note.`,
      },
      {
        summary: [
          { label: "Week", value: p.week },
          { label: "Total", value: `${p.total} h`, big: true },
        ],
      },
    ],
    cta: { label: "Review timesheet", url: p.url },
  })
}

/** An approver approved or sent back a member's week. */
export function timesheetReviewedEmail(p: {
  to: string
  workspaceName: string
  reviewerName: string
  week: string
  approved: boolean
  note: string | null
  url: string
}): EmailMessage {
  return renderEmail({
    to: p.to,
    subject: p.approved
      ? `Your timesheet for ${p.week} was approved`
      : `Your timesheet for ${p.week} needs changes`,
    preheader: p.note
      ? `A note from ${p.reviewerName}`
      : p.approved
        ? `Approved by ${p.reviewerName}`
        : `Sent back by ${p.reviewerName}`,
    title: p.approved ? "Timesheet approved" : "Timesheet needs changes",
    blocks: [
      {
        p: p.approved
          ? `${p.reviewerName} approved your time for ${p.week} in ${p.workspaceName}.`
          : `${p.reviewerName} sent back your time for ${p.week} in ${p.workspaceName}. Make the changes, then submit the week again.`,
      },
      ...(p.note ? [{ quote: p.note }] : []),
    ],
    cta: { label: "Open timesheet", url: p.url },
  })
}

/** Tells the business a client wrote a testimonial for their public page. */
export function testimonialReceivedEmail(p: {
  to: string
  clientName: string
  authorName: string
  body: string
  url: string
}): EmailMessage {
  return renderEmail({
    to: p.to,
    subject: `${p.clientName} left a testimonial`,
    preheader: "Waiting for your approval",
    title: "New testimonial",
    blocks: [
      {
        p: `${p.authorName} (${p.clientName}) wrote a testimonial for your public page. It isn't shown until you approve it.`,
      },
      { quote: p.body },
    ],
    cta: { label: "Review testimonial", url: p.url },
  })
}

/** Tells the business someone asked to hire them; replies go to that person. */
export function hireInquiryEmail(p: {
  to: string
  name: string
  email: string
  company: string | null
  budget: string | null
  message: string
  url: string
}): EmailMessage {
  const who = p.company ? `${p.name} (${p.company})` : p.name
  return renderEmail({
    to: p.to,
    replyTo: p.email,
    subject: `${p.name} wants to hire you`,
    preheader: "Through your public page",
    title: "New hire inquiry",
    blocks: [
      { p: `${who} asked to hire you through your public page.` },
      { quote: p.message },
      {
        summary: [
          { label: "Email", value: p.email },
          ...(p.budget ? [{ label: "Budget", value: p.budget }] : []),
        ],
      },
      { p: `Reply to this email to answer ${p.name} directly.` },
    ],
    cta: { label: "Open inquiries", url: p.url },
  })
}

/** The owner's year in review on 1 January, with the share image. */
export function yearRecapEmail(p: {
  to: string
  businessName: string
  year: number
  growth: string
  tiers: string[]
  pageUrl: string
  imageUrl: string
}): EmailMessage {
  const alt = `${p.businessName}'s ${p.year} on Billleaf`
  return renderEmail({
    to: p.to,
    subject: `${p.businessName}'s ${p.year} on Billleaf`,
    preheader: p.growth,
    title: `Your ${p.year} on Billleaf`,
    blocks: [
      { p: p.growth },
      ...(p.tiers.length
        ? [{ list: p.tiers, title: "Badges you levelled up" }]
        : []),
      {
        html: `<p style="margin:16px 0"><img src="${esc(p.imageUrl)}" alt="${esc(alt)}" width="360" style="display:block;max-width:100%;height:auto;border:0;border-radius:12px"></p><p style="margin:0 0 14px">Share it: the image is on your page until the end of January.</p>`,
        text: `Share image: ${p.imageUrl}`,
      },
    ],
    cta: { label: "See your page", url: p.pageUrl },
  })
}

// ── Billing (Billleaf to workspace owners and admins) ──────────

/** To platform admins: a workspace uploaded proof for a plan. */
export function subscriptionPaymentSubmittedEmail(p: {
  to: string
  workspaceName: string
  plan: string
  amount: string
  reference: string | null
  url: string
}): EmailMessage {
  return renderEmail({
    to: p.to,
    subject: `Subscription payment to review: ${p.workspaceName}`,
    preheader: `${p.amount} for ${p.plan}`,
    title: "Payment to review",
    blocks: [
      {
        p: `${p.workspaceName} paid for ${p.plan}. Check the screenshot, then approve or reject it.`,
      },
      {
        summary: [
          { label: "Amount", value: p.amount, big: true },
          { label: "Plan", value: p.plan },
          ...(p.reference ? [{ label: "Reference", value: p.reference }] : []),
        ],
      },
    ],
    cta: { label: "Review payment", url: p.url },
  })
}

/** To workspace owners: the payment was approved and the plan is active. */
export function subscriptionApprovedEmail(p: {
  to: string
  workspaceName: string
  plan: string
  until: string
  url: string
}): EmailMessage {
  return renderEmail({
    to: p.to,
    subject: `${p.plan} is active for ${p.workspaceName}`,
    preheader: `Active until ${p.until}`,
    title: "Payment approved",
    blocks: [
      {
        p: `Thank you. Your payment was approved and ${p.workspaceName} is on ${p.plan}.`,
      },
      {
        summary: [
          { label: "Plan", value: p.plan },
          { label: "Active until", value: p.until, big: true },
        ],
      },
    ],
    cta: { label: "Open billing", url: p.url },
  })
}

/** To workspace owners: the payment couldn't be matched. */
export function subscriptionRejectedEmail(p: {
  to: string
  workspaceName: string
  plan: string
  amount: string
  reason: string
  url: string
}): EmailMessage {
  return renderEmail({
    to: p.to,
    subject: `Your ${p.plan} payment needs another look`,
    preheader: "A note from Billleaf",
    title: "Payment not approved",
    blocks: [
      {
        p: `We couldn't confirm the ${p.amount} payment for ${p.plan} on ${p.workspaceName}. Our note:`,
      },
      { quote: p.reason },
      { p: "You can upload a new screenshot from the billing page." },
    ],
    cta: { label: "Open billing", url: p.url },
  })
}

/** To workspace owners: renewal reminders and the end of the plan. */
export function subscriptionReminderEmail(p: {
  to: string
  workspaceName: string
  plan: string
  stage: "7d" | "1d" | "ended"
  /** Period end (7d/1d) or the end of the grace period (ended). */
  date: string
  url: string
}): EmailMessage {
  const ended = p.stage === "ended"
  return renderEmail({
    to: p.to,
    subject: ended
      ? `Your ${p.plan} plan has ended`
      : p.stage === "1d"
        ? `Your ${p.plan} plan ends tomorrow`
        : `Your ${p.plan} plan ends in 7 days`,
    preheader: ended
      ? `${p.plan} features keep working until ${p.date}`
      : `Renew to keep ${p.plan} features`,
    title: ended ? "Your plan has ended" : "Your plan ends soon",
    blocks: [
      {
        p: ended
          ? `${p.workspaceName}'s ${p.plan} plan has ended. It keeps working until ${p.date}; after that the workspace moves to Free limits. Nothing is deleted.`
          : `${p.workspaceName}'s ${p.plan} plan ends on ${p.date}. Renew to keep your ${p.plan} features.`,
      },
    ],
    cta: { label: "Renew plan", url: p.url },
  })
}

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export * from "./broadcast.js"
