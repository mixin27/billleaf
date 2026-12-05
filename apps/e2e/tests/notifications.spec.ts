import { expect, test } from "@playwright/test"

import {
  createWorkspace,
  signUpAndSignIn,
  uniqueEmail,
} from "../support/accounts"
import { api } from "../support/api"
import { linkIn, waitForEmail } from "../support/mailpit"

test("a client accepts a quote and the owner's bell shows it", async ({
  page,
  browser,
}) => {
  await signUpAndSignIn(page, "Bell Owner")
  const slug = await createWorkspace(page, "Bell Studio")
  const clientEmail = uniqueEmail("bell-client")

  // Set-up through the API: a client and an emailed quote.
  const client = await api(page, slug, "POST", "/v1/clients", {
    name: "Fabrikam",
    email: clientEmail,
  })
  const quote = await api(page, slug, "POST", "/v1/quotes", {
    clientId: client.id,
    title: "Brand refresh",
    lines: [{ description: "Design", quantity: 1, unitPrice: 50_000 }],
  })
  await api(page, slug, "POST", `/v1/quotes/${quote.id}/send`)
  await api(page, slug, "POST", `/v1/quotes/${quote.id}/email`, {})

  await page.goto(`/${slug}`)
  const bell = page.getByRole("button", { name: /^Notifications/ })
  await expect(bell).toHaveAccessibleName("Notifications, none unread")

  // The client accepts in the portal.
  const mail = await waitForEmail(clientEmail, /quote/i)
  const portal = await (await browser.newContext()).newPage()
  await portal.goto(linkIn(mail, /\/portal\//))
  await portal.getByLabel("Your full name").fill("Fabrikam Buyer")
  await portal.getByRole("button", { name: "Accept quote" }).click()
  await expect(portal.getByText(/accepted/i).first()).toBeVisible()

  // The badge updates live, without a reload.
  await expect(bell).toHaveAccessibleName("Notifications, 1 unread")
  await bell.click()
  const item = page.getByRole("button", {
    name: /Fabrikam accepted QUO-0001/,
  })
  await expect(item).toContainText("Bell Studio")
  await item.click()

  // It opens the quote and is read now.
  await expect(page).toHaveURL(new RegExp(`/${slug}/quotes/${quote.id}$`))
  await expect(bell).toHaveAccessibleName("Notifications, none unread")
})
