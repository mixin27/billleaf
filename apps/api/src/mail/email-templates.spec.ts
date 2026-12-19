import {
  broadcastEmail,
  documentEmail,
  greetingFor,
  invoiceReminderEmail,
  portalSignInEmail,
  resetPasswordEmail,
} from "@workspace/emails"
import { describe, expect, it } from "vitest"

const pdf = { filename: "INV-0042.pdf", contentBase64: "JVBERg==" }
const business = {
  name: "Studio Lin",
  email: "hello@studiolin.test",
  phone: "+95 9 555 0142",
  credit: true,
}

describe("client emails", () => {
  const invoice = (over: Partial<Parameters<typeof documentEmail>[0]> = {}) =>
    documentEmail({
      to: "aung@goldentea.test",
      kind: "Invoice",
      number: "INV-0042",
      business,
      greetingName: "Aung Min",
      amount: "MMK 850,000",
      dueOrValid: "Dec 31, 2026",
      message: "Thanks again <3",
      replyTo: "hello@studiolin.test",
      pdf,
      portalUrl: "https://app.test/portal/studio/auth?token=t",
      paymentInstructions: ["KBZPay · Studio Lin · 09 555 0142"],
      ...over,
    })

  it("is sent in the business's name, with its sign-off and contact line", () => {
    const m = invoice()
    expect(m.fromName).toBe("Studio Lin via Billleaf")
    expect(m.subject).toBe("Invoice INV-0042 from Studio Lin")
    expect(m.replyTo).toBe("hello@studiolin.test")
    expect(m.html).toContain("Hi Aung,")
    expect(m.html).toContain("Thank you,<br>Studio Lin")
    expect(m.html).toContain(
      "Studio Lin · hello@studiolin.test · +95 9 555 0142"
    )
    expect(m.html).toContain("Sent with Billleaf")
    expect(m.html).not.toContain("Your work. Your business.")
  })

  it("puts the key figures in a summary and mirrors it in plain text", () => {
    const m = invoice()
    expect(m.html).toContain("MMK 850,000 due Dec 31, 2026") // preheader
    expect(m.text).toContain("Hi Aung,")
    expect(m.text).toContain("Amount due: MMK 850,000")
    expect(m.text).toContain("Due date: Dec 31, 2026")
    expect(m.text).toContain("How to pay:\n- KBZPay · Studio Lin · 09 555 0142")
    expect(m.text).toContain(
      "View invoice: https://app.test/portal/studio/auth?token=t"
    )
    expect(m.text).toContain("Thank you,\nStudio Lin")
  })

  it("writes the link under the button and escapes the sender's message", () => {
    const m = invoice()
    expect(m.html).toContain("Or open this link:")
    expect(m.html).toContain("Thanks again &#60;3")
    expect(m.html).not.toContain("Thanks again <3")
  })

  it("says Hello without a name, and drops the credit with branding", () => {
    const logo = {
      filename: "logo.png",
      contentBase64: "iVBORw0KGgo=",
      contentType: "image/png",
    }
    const m = invoice({
      greetingName: null,
      business: { ...business, credit: false, logo },
    })
    expect(m.html).toContain("Hello,")
    expect(m.html).not.toContain("Sent with Billleaf")
    expect(m.html).toContain('src="cid:business-logo"')
    expect(m.attachments?.map((a) => a.cid ?? a.filename)).toEqual([
      "business-logo",
      "INV-0042.pdf",
    ])
  })

  it("words reminders by how late the invoice is", () => {
    const base = {
      to: "aung@goldentea.test",
      business,
      number: "INV-0042",
      amountDue: "MMK 850,000",
      dueDate: "Dec 31, 2026",
      portalUrl: "https://app.test/i",
    }
    expect(invoiceReminderEmail({ ...base, offsetDays: -3 }).subject).toBe(
      "Reminder: invoice INV-0042 is due on Dec 31, 2026"
    )
    expect(invoiceReminderEmail({ ...base, offsetDays: -3 }).html).toContain(
      "MMK 850,000 due in 3 days"
    )
    const late = invoiceReminderEmail({ ...base, offsetDays: 7 })
    expect(late.subject).toBe("Invoice INV-0042 is overdue")
    expect(late.text).toContain("Outstanding: MMK 850,000")
    expect(late.fromName).toBe("Studio Lin via Billleaf")
  })

  it("lists one link per client for portal sign-in, with no sign-off", () => {
    const m = portalSignInEmail({
      to: "aung@goldentea.test",
      business: { name: "Studio Lin" },
      links: [
        { clientName: "Golden Tea", url: "https://app.test/a" },
        { clientName: "Lotus Spa", url: "https://app.test/b" },
      ],
    })
    expect(m.text).toContain("Golden Tea: https://app.test/a")
    expect(m.text).toContain("Lotus Spa: https://app.test/b")
    expect(m.html).not.toContain("Thank you,")
    expect(m.html).not.toContain("Sent with Billleaf")
  })
})

describe("account emails", () => {
  it("come from Billleaf with the account footer", () => {
    const m = resetPasswordEmail({
      to: "kyaw@studio.test",
      name: "Kyaw Zayar Tun",
      url: "https://app.test/reset?t=1",
    })
    expect(m.fromName).toBeUndefined()
    expect(m.html).toContain("Hi Kyaw,")
    expect(m.text).toContain(
      "You're receiving this because you have a Billleaf account."
    )
    expect(m.text).toContain("Reset password: https://app.test/reset?t=1")
  })

  it("keeps the broadcast's unsubscribe footer and headers", () => {
    const m = broadcastEmail({
      to: "kyaw@studio.test",
      kind: "marketing",
      subject: "What's new",
      bodyMd: "**Hello!**",
      unsubscribe: {
        page: "https://app.test/u",
        oneClick: "https://api.test/u",
      },
    })
    expect(m.html).toContain("<strong>Hello!</strong>")
    expect(m.html).toContain("Unsubscribe")
    expect(m.text).toContain("Unsubscribe: https://app.test/u")
    expect(m.headers?.["List-Unsubscribe"]).toBe("<https://api.test/u>")
  })
})

describe("greetingFor", () => {
  it("uses the first name, or Hello", () => {
    expect(greetingFor("Aung Min")).toBe("Hi Aung,")
    expect(greetingFor("  ")).toBe("Hello,")
    expect(greetingFor(null)).toBe("Hello,")
  })
})
