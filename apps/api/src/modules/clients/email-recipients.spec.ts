import { BadRequestException } from "@nestjs/common"
import { describe, expect, it } from "vitest"

import type { ClientsRepository } from "./clients.repository.js"
import { clientRecipients, recipientsMetadata } from "./email-recipients.js"

function repo(
  client: { email: string | null; emailCc: string[] } | null,
  contacts: { email: string | null; isPrimary: boolean }[] = []
) {
  return {
    findById: async () => client,
    listContacts: async () => contacts,
  } as unknown as ClientsRepository
}

describe("clientRecipients", () => {
  const client = { email: "billing@c.test", emailCc: ["accounts@c.test"] }

  it("falls back to the primary contact, then the client email", async () => {
    const r = await clientRecipients(
      repo(client, [
        { email: "other@c.test", isPrimary: false },
        { email: "primary@c.test", isPrimary: true },
      ]),
      [],
      "c1",
      {}
    )
    expect(r.to).toBe("primary@c.test")
    expect((await clientRecipients(repo(client), [], "c1", {})).to).toBe(
      "billing@c.test"
    )
  })

  it("uses the saved CC and workspace BCC when left out", async () => {
    expect(
      await clientRecipients(repo(client), ["me@ws.test"], "c1", {})
    ).toEqual({
      to: "billing@c.test",
      cc: ["accounts@c.test"],
      bcc: ["me@ws.test"],
    })
  })

  it("an empty list means none; given lists replace the defaults", async () => {
    expect(
      await clientRecipients(repo(client), ["me@ws.test"], "c1", {
        cc: [],
        bcc: ["x@y.test"],
      })
    ).toEqual({ to: "billing@c.test", cc: [], bcc: ["x@y.test"] })
  })

  it("throws no_recipient when there's nobody to send to", async () => {
    await expect(
      clientRecipients(repo({ email: null, emailCc: [] }), [], "c1", {})
    ).rejects.toBeInstanceOf(BadRequestException)
  })

  it("leaves empty CC/BCC out of the audit metadata", () => {
    expect(recipientsMetadata({ to: "a@b.test", cc: [], bcc: [] })).toEqual({
      to: "a@b.test",
    })
  })
})
