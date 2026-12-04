import { expect, test } from "@playwright/test"

import { createWorkspace, signUpAndSignIn } from "../support/accounts"
import { api } from "../support/api"

test("a quote with a deposit makes a deposit invoice when accepted", async ({
  page,
}) => {
  await signUpAndSignIn(page, "Deposit Owner")
  const slug = await createWorkspace(page, "Deposit Studio")
  const client = await api(page, slug, "POST", "/v1/clients", {
    name: "Upfront Co",
    currency: "USD",
  })

  // Set a 40% deposit in the quote editor.
  await page.goto(`/${slug}/quotes/new?clientId=${client.id}`)
  await page.getByLabel("Description").first().fill("Brand identity")
  await page.getByLabel("Unit price").first().fill("1000")
  await page.getByRole("combobox", { name: "Deposit" }).click()
  await page.getByRole("option", { name: "Deposit %" }).click()
  await page.getByLabel("Deposit percent").fill("40")
  await expect(
    page.getByText("due when the client accepts", { exact: false })
  ).toContainText("400.00")
  await page.getByRole("button", { name: "Create draft" }).click()
  await expect(page).toHaveURL(/\/quotes\/[0-9a-f-]+$/)
  await expect(page.getByText("Deposit due on acceptance (40%)")).toBeVisible()
  const quoteId = page.url().split("/").pop()!

  // Send and accept it (setup through the API), then follow the link.
  await api(page, slug, "POST", `/v1/quotes/${quoteId}/send`)
  await api(page, slug, "POST", `/v1/quotes/${quoteId}/accept`)
  await page.reload()
  await page.getByRole("link", { name: "draft" }).click()
  await expect(page).toHaveURL(/\/invoices\/[0-9a-f-]+$/)
  await expect(
    page.locator('[data-slot="badge"]', { hasText: /^Deposit$/ })
  ).toBeVisible()
  await expect(page.getByText("Deposit (40%) for quote")).toBeVisible()
})
