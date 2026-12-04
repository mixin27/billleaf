import { expect, test } from "@playwright/test"

import { createWorkspace, signUpAndSignIn } from "../support/accounts"
import { api } from "../support/api"

test("a retainer becomes client credit that pays an invoice", async ({
  page,
}) => {
  await signUpAndSignIn(page, "Retainer Owner")
  const slug = await createWorkspace(page, "Retainer Studio")
  const client = await api(page, slug, "POST", "/v1/clients", {
    name: "Prepaid Co",
    currency: "USD",
  })

  // Request a top-up from the client page → draft retainer invoice.
  await page.goto(`/${slug}/clients/${client.id}`)
  await expect(page.getByText("No credit yet.", { exact: false })).toBeVisible()
  await page.getByRole("button", { name: "Request top-up" }).click()
  const topUp = page.getByRole("dialog")
  await topUp.getByLabel("Amount (USD)").fill("500")
  await topUp.getByRole("button", { name: "Create draft" }).click()
  await expect(page).toHaveURL(/\/invoices\/[0-9a-f-]+$/)
  await expect(
    page.locator('[data-slot="badge"]', { hasText: /^Retainer$/ })
  ).toBeVisible()
  const retainerId = page.url().split("/").pop()!

  // Issue it and record the client's payment (setup through the API).
  await api(page, slug, "POST", `/v1/invoices/${retainerId}/issue`)
  await api(page, slug, "POST", `/v1/invoices/${retainerId}/payments`, {
    amount: 50_000,
  })

  // A work invoice: use the credit on it from the invoice page.
  const work = await api(page, slug, "POST", "/v1/invoices", {
    clientId: client.id,
    lines: [{ description: "Design", quantity: 1, unitPrice: 30_000 }],
  })
  await api(page, slug, "POST", `/v1/invoices/${work.id}/issue`)
  await page.goto(`/${slug}/invoices/${work.id}`)
  await page.getByRole("button", { name: "Use credit" }).click()
  const use = page.getByRole("dialog")
  await expect(use.getByLabel("Amount (USD)")).toHaveValue(/^300(\.00)?$/)
  await use.getByRole("button", { name: "Use credit" }).click()
  await expect(page.getByText("invoice paid", { exact: false })).toBeVisible()
  await expect(page.getByText("Credit applied")).toBeVisible()
  await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible()

  // The client page shows what's left and the history.
  await page.goto(`/${slug}/clients/${client.id}`)
  await expect(page.getByTestId("credit-balance")).toContainText("200.00")
  const history = page.getByTestId("credit-history")
  await expect(history).toContainText("Used on invoice")
  await expect(history).toContainText("Paid in")
})
