import type { EmailMessage } from "@workspace/emails"
import nodemailer, { type Transporter } from "nodemailer"

import type { Env } from "../core/config/env.js"

/** Sends one message (nodemailer over SMTP_URL in the worker; fakes in tests). */
export type SendMail = (message: EmailMessage) => Promise<void>

/**
 * The worker's SMTP transport. Fails fast (and retries) instead of hanging
 * past the job lock: a slow DNS lookup or an unresponsive server otherwise
 * stalls the queue.
 */
export function createSendMail(env: Env): SendMail {
  const transport: Transporter = nodemailer.createTransport({
    url: env.SMTP_URL,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    dnsTimeout: 10_000,
  })
  const fromAddress = /<([^>]+)>/.exec(env.EMAIL_FROM)?.[1] ?? env.EMAIL_FROM
  return async (m) => {
    await transport.sendMail({
      // Client emails go out as "Studio Lin via Billleaf" from our address.
      from: m.fromName
        ? { name: m.fromName, address: fromAddress }
        : env.EMAIL_FROM,
      to: m.to,
      cc: m.cc?.length ? m.cc : undefined,
      bcc: m.bcc?.length ? m.bcc : undefined,
      subject: m.subject,
      html: m.html,
      text: m.text,
      replyTo: m.replyTo,
      headers: m.headers,
      attachments: m.attachments?.map((a) => ({
        filename: a.filename,
        content: Buffer.from(a.contentBase64, "base64"),
        contentType: a.contentType,
        ...(a.cid ? { cid: a.cid } : {}),
      })),
    })
  }
}
