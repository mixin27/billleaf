import type { EmailMessage } from "@workspace/emails"
import { broadcastRecipients, user } from "@workspace/db"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { BroadcastDelivery } from "../../src/admin/broadcasts/broadcast-delivery.js"
import { Client, startApp, type TestApp } from "./harness.js"

let t: TestApp

beforeAll(async () => {
  t = await startApp()
})

afterAll(async () => {
  await t?.close()
})

const env = () => ({
  API_URL: process.env.API_URL!,
  WEB_URL: process.env.WEB_URL!,
  BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET!,
})

/** The worker's delivery with an inbox instead of SMTP. */
function worker(fail: (m: EmailMessage) => boolean = () => false) {
  const inbox: EmailMessage[] = []
  const delivery = new BroadcastDelivery(t.db, env(), async (m) => {
    if (fail(m)) throw new Error("SMTP said no")
    inbox.push(m)
  })
  /** Plan, then deliver everyone (each on its last attempt). */
  const run = async (broadcastId: string) => {
    const rows = await delivery.plan({ broadcastId, scheduledAt: null })
    for (const r of rows) await delivery.deliver(r.id, true)
    return rows.length
  }
  return { inbox, delivery, run }
}

let signedIn: Promise<Client> | undefined
/** The platform admin (2FA on), signed in once for the file. */
function admin() {
  signedIn ??= signInAdmin()
  return signedIn
}
async function signInAdmin() {
  const a = new Client(t)
  await a.signUp("Broadcast Admin", "broadcast.admin@example.test")
  await t.db
    .update(user)
    .set({ twoFactorEnabled: true })
    .where(eq(user.email, "broadcast.admin@example.test"))
  a.forgetSessionCache()
  return a
}

describe("admin broadcasts", () => {
  it("asks for consent, sends product news only to opted-in users, and unsubscribes in one click", async () => {
    // Opted in at sign-up: the consent time is recorded.
    const optedIn = new Client(t)
    const optedInEmail = `news.${Date.now()}@example.test`
    const up = await optedIn.post("/api/auth/sign-up/email", {
      name: "News Reader",
      email: optedInEmail,
      password: "integration-password-123",
      marketingEmails: true,
    })
    expect(up.status).toBe(200)
    await t.db
      .update(user)
      .set({ emailVerified: true })
      .where(eq(user.email, optedInEmail))
    const [row] = await t.db
      .select()
      .from(user)
      .where(eq(user.email, optedInEmail))
    expect(row!.marketingEmails).toBe(true)
    expect(row!.marketingEmailsAt).toBeInstanceOf(Date)

    const quiet = new Client(t)
    const { email: quietEmail } = await quiet.signUp("Quiet User")
    const banned = new Client(t)
    const { email: bannedEmail } = await banned.signUp("Banned User")
    await t.db
      .update(user)
      .set({ banned: true, marketingEmails: true })
      .where(eq(user.email, bannedEmail))

    // Your own choice, from the account page.
    expect((await quiet.get("/v1/me/email-preferences")).body).toEqual({
      marketing: false,
    })

    // Hidden from everyone but platform admins.
    expect((await quiet.get("/v1/admin/broadcasts")).status).toBe(404)
    const a = await admin()

    const emails = [
      optedInEmail,
      quietEmail,
      bannedEmail,
      "nobody@nowhere.test",
    ]
    const audience = { type: "emails", emails }
    const news = await a.post("/v1/admin/broadcasts/audience", {
      kind: "marketing",
      audience,
    })
    expect(news.body).toEqual({
      count: 1,
      unknownEmails: ["nobody@nowhere.test"],
      excludedEmails: [quietEmail, bannedEmail],
      unknownWorkspaces: [],
      withPhone: null,
    })
    const service = await a.post("/v1/admin/broadcasts/audience", {
      kind: "announcement",
      audience,
    })
    expect(service.body.count).toBe(2)
    expect(service.body.excludedEmails).toEqual([bannedEmail])

    // A draft, previewed as recipients will see it.
    const draft = {
      kind: "marketing",
      subject: "What's new in Billleaf",
      preheader: "Receipts, deposits and more",
      bodyMd: "**Hello!** <b>raw</b>\n\n- one\n- two",
      ctaLabel: "Open Billleaf",
      ctaUrl: "https://billleaf.com",
      audience,
    }
    const preview = await a.post("/v1/admin/broadcasts/preview", draft)
    expect(preview.status).toBe(200)
    expect(preview.body.html).toContain("<strong>Hello!</strong>")
    expect(preview.body.html).toContain("&#60;b&#62;raw")
    expect(preview.body.html).toContain("Unsubscribe")
    expect(
      (
        await a.post("/v1/admin/broadcasts", {
          ...draft,
          ctaUrl: "javascript:alert(1)",
        })
      ).status
    ).toBe(422)

    const created = await a.post("/v1/admin/broadcasts", draft)
    expect(created.status).toBe(201)
    expect(created.body).toMatchObject({ status: "draft", kind: "marketing" })
    const id = created.body.id as string
    expect((await a.post(`/v1/admin/broadcasts/${id}/test`)).status).toBe(204)

    const sent = await a.post(`/v1/admin/broadcasts/${id}/send`, {})
    expect(sent.body.status).toBe("sending")
    // Sent emails can't be edited.
    expect((await a.put(`/v1/admin/broadcasts/${id}`, draft)).status).toBe(409)

    const w = worker()
    expect(await w.run(id)).toBe(1)
    expect(w.inbox.map((m) => m.to)).toEqual([optedInEmail])
    const message = w.inbox[0]!
    expect(message.headers?.["List-Unsubscribe-Post"]).toBe(
      "List-Unsubscribe=One-Click"
    )
    // Planning again adds nobody twice.
    expect(await w.run(id)).toBe(0)
    expect(w.inbox).toHaveLength(1)

    const done = (await a.get(`/v1/admin/broadcasts/${id}`)).body
    expect(done.status).toBe("sent")
    expect(done.counts).toMatchObject({ total: 1, sent: 1, failed: 0 })

    // One-click unsubscribe, as a mail app does it.
    const oneClick = /<([^>]+)>/.exec(
      message.headers!["List-Unsubscribe"]!
    )![1]!
    const url = oneClick.replace(process.env.API_URL!, "")
    const who = await t.app.inject({ method: "GET", url })
    expect(JSON.parse(who.body)).toMatchObject({ marketing: true })
    expect(JSON.parse(who.body).email).toMatch(/^n\*\*\*@example\.test$/)
    const unsub = await t.app.inject({
      method: "POST",
      url,
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: "List-Unsubscribe=One-Click",
    })
    expect(unsub.statusCode).toBe(200)
    expect(JSON.parse(unsub.body).marketing).toBe(false)
    const [after] = await t.db
      .select({ m: user.marketingEmails })
      .from(user)
      .where(eq(user.email, optedInEmail))
    expect(after!.m).toBe(false)

    // A forged link does nothing, and other routes still refuse forms.
    const forged = await t.app.inject({
      method: "POST",
      url: url.replace(/.{4}$/, "AAAA"),
    })
    expect(forged.statusCode).toBe(404)
    const form = await t.app.inject({
      method: "POST",
      url: "/v1/clients",
      headers: {
        ...quiet.headers(),
        "content-type": "application/x-www-form-urlencoded",
      },
      payload: "name=Evil",
    })
    expect(form.statusCode).toBe(415)

    // Nobody opted in any more: sending again is refused.
    const again = await a.post("/v1/admin/broadcasts", draft)
    const empty = await a.post(`/v1/admin/broadcasts/${again.body.id}/send`, {})
    expect(empty.status).toBe(422)
    expect(empty.body.code).toBe("empty_audience")

    // Opting back in from the account page.
    expect(
      (await quiet.put("/v1/me/email-preferences", { marketing: true })).body
    ).toEqual({ marketing: true })
  })

  it("retries only failed recipients and never sends twice", async () => {
    const a = await admin()
    const one = new Client(t)
    const { email: okEmail } = await one.signUp("Gets It")
    const two = new Client(t)
    const { email: badEmail } = await two.signUp("Bounces Once")

    const created = await a.post("/v1/admin/broadcasts", {
      kind: "announcement",
      subject: "Planned maintenance on Sunday",
      bodyMd: "Billleaf is down for 30 minutes.",
      audience: { type: "emails", emails: [okEmail, badEmail] },
    })
    const id = created.body.id as string
    expect((await a.post(`/v1/admin/broadcasts/${id}/send`, {})).status).toBe(
      200
    )

    let failing = true
    const w = worker((m) => failing && m.to === badEmail)
    await w.run(id)
    expect(w.inbox.map((m) => m.to)).toEqual([okEmail])
    // Service announcements have no unsubscribe.
    expect(w.inbox[0]!.headers).toBeUndefined()
    let b = (await a.get(`/v1/admin/broadcasts/${id}`)).body
    expect(b.status).toBe("sent")
    expect(b.counts).toMatchObject({ sent: 1, failed: 1 })
    const failed = (
      await a.get(`/v1/admin/broadcasts/${id}/recipients?status=failed`)
    ).body.items
    expect(failed).toEqual([
      expect.objectContaining({ email: badEmail, error: "SMTP said no" }),
    ])

    failing = false
    b = (await a.post(`/v1/admin/broadcasts/${id}/retry-failed`)).body
    expect(b.status).toBe("sending")
    const [retry] = await t.db
      .select()
      .from(broadcastRecipients)
      .where(eq(broadcastRecipients.email, badEmail))
    await w.delivery.deliver(retry!.id, true)
    // The one already sent isn't sent again, even if its job runs twice.
    const [sentRow] = await t.db
      .select()
      .from(broadcastRecipients)
      .where(eq(broadcastRecipients.email, okEmail))
    await w.delivery.deliver(sentRow!.id, true)
    expect(w.inbox.map((m) => m.to)).toEqual([okEmail, badEmail])
    b = (await a.get(`/v1/admin/broadcasts/${id}`)).body
    expect(b.status).toBe("sent")
    expect(b.counts).toMatchObject({ total: 2, sent: 2, failed: 0 })
  })
})
