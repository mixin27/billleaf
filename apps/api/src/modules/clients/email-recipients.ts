import { BadRequestException } from "@nestjs/common"
import { type EmailRecipients, normalizeRecipients } from "@workspace/contracts"

import type { ClientsRepository } from "./clients.repository.js"

/** What a "send by email" request can carry (see `sendDocumentSchema`). */
export type SendEmailOptions = {
  to?: string
  cc?: string[]
  bcc?: string[]
  message?: string | null
}

/** Where a client's documents go: primary contact, client email, any contact. */
export async function defaultClientEmail(
  clients: ClientsRepository,
  clientId: string
): Promise<string | null> {
  const [client, contacts] = await Promise.all([
    clients.findById(clientId),
    clients.listContacts(clientId),
  ])
  return (
    contacts.find((c) => c.isPrimary && c.email)?.email ??
    client?.email ??
    contacts.find((c) => c.email)?.email ??
    null
  )
}

/**
 * To/Cc/Bcc for an email to a client. Cc left out (undefined) copies in the
 * client's saved CC, Bcc left out uses the workspace's "always BCC"; an empty
 * list sends none. Throws `no_recipient` when there's nobody to send to.
 */
export async function clientRecipients(
  clients: ClientsRepository,
  workspaceBcc: readonly string[],
  clientId: string,
  opts: { to?: string | null; cc?: string[]; bcc?: string[] }
): Promise<EmailRecipients> {
  const to = opts.to || (await defaultClientEmail(clients, clientId))
  if (!to) {
    throw new BadRequestException({
      message:
        "This client has no email address. Add one or enter a recipient.",
      code: "no_recipient",
    })
  }
  const cc = opts.cc ?? (await clients.findById(clientId))?.emailCc ?? []
  return normalizeRecipients({ to, cc, bcc: opts.bcc ?? workspaceBcc })
}

/** For the audit log: who an email went to (Cc/Bcc only when used). */
export function recipientsMetadata(r: EmailRecipients) {
  return {
    to: r.to,
    ...(r.cc.length ? { cc: r.cc } : {}),
    ...(r.bcc.length ? { bcc: r.bcc } : {}),
  }
}
