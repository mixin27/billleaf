import { expect, test } from "@playwright/test"

import {
  createWorkspace,
  signUpAndSignIn,
  uniqueEmail,
} from "../support/accounts"
import { api } from "../support/api"
import { waitForEmail } from "../support/mailpit"

test("always-BCC, a client's CC and a contact copied in reach the inbox", async ({
  page,
}) => {
  const me = await signUpAndSignIn(page, "Cora Copies")
  const slug = await createWorkspace(page, "Cora Studio")
  const clientEmail = uniqueEmail("billing")
  const accounts = uniqueEmail("accounts")
  const pm = uniqueEmail("pm")

  // Settings → General: a hidden copy of every client email to me.
  await page.goto(`/${slug}/settings/general`)
  await page.getByLabel("Always BCC").fill(me)
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page.getByText("Workspace profile saved")).toBeVisible()

  // A client whose accounts team is always copied in.
  await page.goto(`/${slug}/clients`)
  await page
    .getByRole("button", { name: /New client/ })
    .first()
    .click()
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("Name").fill("Copy Co")
  await dialog.getByLabel("Email", { exact: true }).fill(clientEmail)
  await dialog.getByLabel("Always CC").fill(accounts)
  await dialog.getByRole("button", { name: "Create client" }).click()
  await expect(dialog).toBeHidden()

  // Set-up through the API: a contact and an issued invoice.
  const clients = await api(page, slug, "GET", "/v1/clients?q=Copy")
  const client = clients.items[0]
  await api(page, slug, "POST", `/v1/clients/${client.id}/contacts`, {
    name: "Pat PM",
    email: pm,
  })
  const invoice = await api(page, slug, "POST", "/v1/invoices", {
    clientId: client.id,
    lines: [{ description: "Design", quantity: 1, unitPrice: 30_000 }],
  })
  const issued = await api(
    page,
    slug,
    "POST",
    `/v1/invoices/${invoice.id}/issue`
  )

  // Send: CC and BCC start with the defaults; add the contact with a click.
  await page.goto(`/${slug}/invoices/${invoice.id}`)
  await page.getByRole("button", { name: "Send", exact: true }).click()
  const send = page.getByRole("dialog", { name: /Email INV-/ })
  await expect(send.getByLabel("CC", { exact: true })).toHaveValue(accounts)
  await expect(send.getByLabel("BCC")).toHaveValue(me)
  await send.getByRole("button", { name: "Pat PM" }).click()
  await expect(send.getByLabel("CC", { exact: true })).toHaveValue(
    `${accounts}, ${pm}`
  )
  await send.getByRole("button", { name: "Send email" }).click()
  await expect(send).toBeHidden()

  const mail = await waitForEmail(clientEmail, new RegExp(issued.number))
  expect(mail.cc).toEqual([accounts, pm])
  expect(mail.bcc).toEqual([me])
  // Copied-in people see the same email; the BCC'd address is hidden.
  expect(mail.html).not.toContain(me)
})
