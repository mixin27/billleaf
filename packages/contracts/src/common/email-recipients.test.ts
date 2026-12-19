import { describe, expect, it } from "vitest"

import {
  bccEmailsSchema,
  ccEmailsSchema,
  normalizeRecipients,
  splitEmails,
  uniqueEmails,
} from "./email-recipients.js"

describe("email recipients", () => {
  it("splits typed lists on commas, semicolons and spaces", () => {
    expect(splitEmails(" a@x.com, b@y.com;c@z.com  d@w.com,,")).toEqual([
      "a@x.com",
      "b@y.com",
      "c@z.com",
      "d@w.com",
    ])
    expect(splitEmails("")).toEqual([])
  })

  it("drops repeats ignoring case, keeping the first spelling", () => {
    expect(uniqueEmails(["Ann@X.com", "ann@x.com", "bo@x.com"])).toEqual([
      "Ann@X.com",
      "bo@x.com",
    ])
  })

  it("caps CC and BCC at 5 and checks each address", () => {
    const five = ["a", "b", "c", "d", "e"].map((s) => `${s}@x.com`)
    expect(ccEmailsSchema.parse(five)).toHaveLength(5)
    expect(ccEmailsSchema.safeParse([...five, "f@x.com"]).success).toBe(false)
    expect(bccEmailsSchema.safeParse([...five, "f@x.com"]).success).toBe(false)
    expect(ccEmailsSchema.safeParse(["nope"]).success).toBe(false)
  })

  it("sends each address once: To, then CC, then BCC", () => {
    expect(
      normalizeRecipients({
        to: "Boss@x.com",
        cc: ["boss@x.com", "ops@x.com"],
        bcc: ["OPS@x.com", "me@y.com", "me@y.com"],
      })
    ).toEqual({ to: "Boss@x.com", cc: ["ops@x.com"], bcc: ["me@y.com"] })
    expect(normalizeRecipients({ to: "a@x.com" })).toEqual({
      to: "a@x.com",
      cc: [],
      bcc: [],
    })
  })
})
