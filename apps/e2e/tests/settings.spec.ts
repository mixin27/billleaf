import { expect, test } from "@playwright/test"

import { createWorkspace, signUpAndSignIn } from "../support/accounts"

const PAGES = [
  ["Workspace", "General"],
  ["Workspace", "Members"],
  ["Workspace", "Roles & permissions"],
  ["Time", "Time rules & approvals"],
  ["Time", "Client time sharing"],
  ["Time", "Rates"],
  ["Getting paid", "Payment methods"],
  ["Getting paid", "Invoice reminders"],
  ["Portfolio", "Portfolio"],
  ["Developers", "API keys"],
  ["Developers", "Webhooks"],
  ["Plan & data", "Billing"],
  ["Plan & data", "Labs"],
  ["Plan & data", "Audit log"],
  ["Plan & data", "Data"],
] as const

test("settings has its own sidebar with groups that open and close", async ({
  page,
}) => {
  await signUpAndSignIn(page, "Settings Owner")
  const slug = await createWorkspace(page, "Settings Studio")
  await page.goto(`/${slug}/clients`)

  // Settings swaps the app's sidebar for its own.
  await page.getByRole("link", { name: "Settings", exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/${slug}/settings/general$`))
  const nav = page.locator('[data-sidebar="sidebar"]').first()
  await expect(nav.getByRole("link", { name: "Clients" })).toHaveCount(0)
  await expect(
    page.getByRole("heading", { level: 1, name: "General" })
  ).toBeVisible()

  // Every page opens from it, with its title.
  for (const [, title] of PAGES) {
    await nav.getByRole("link", { name: title, exact: true }).click()
    await expect(
      page.getByRole("heading", { level: 1, name: title })
    ).toBeVisible()
    await expect(
      nav.getByRole("link", { name: title, exact: true })
    ).toHaveAttribute("aria-current", "page")
  }

  // A group closes, stays closed after a reload, and opens again.
  const developers = nav.getByRole("button", { name: "Developers" })
  await developers.click()
  await expect(nav.getByRole("link", { name: "API keys" })).toHaveCount(0)
  await page.reload()
  await expect(nav.getByRole("link", { name: "API keys" })).toHaveCount(0)
  await developers.click()
  await expect(nav.getByRole("link", { name: "API keys" })).toBeVisible()

  // Old links to a section of General land on its own page.
  await page.goto(`/${slug}/settings/general#reminders`)
  await expect(page).toHaveURL(new RegExp(`/${slug}/settings/reminders$`))
  await expect(
    page.getByRole("heading", { level: 1, name: "Invoice reminders" })
  ).toBeVisible()

  // Your account opens in the same sidebar; Back returns to the app.
  await nav.getByRole("link", { name: "Your account" }).click()
  await expect(page).toHaveURL(new RegExp(`/${slug}/account$`))
  await nav.getByRole("link", { name: "Back to Settings Studio" }).click()
  await expect(page).toHaveURL(new RegExp(`/${slug}/clients$`))
  await expect(nav.getByRole("link", { name: "Clients" })).toBeVisible()
})
