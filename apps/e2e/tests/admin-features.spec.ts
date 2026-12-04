import { expect, type Page, test } from "@playwright/test"

import { createWorkspace, signUpAndSignIn } from "../support/accounts"
import { enableTwoFactor } from "../support/db"

const ADMIN = "features.admin@e2e.test"

async function signInAdmin(page: Page) {
  await signUpAndSignIn(page, "Features Admin", ADMIN)
  await enableTwoFactor(ADMIN)
  // Drop Better Auth's cached session data so the API reads 2FA again.
  const ctx = page.context()
  const cookies = await ctx.cookies()
  await ctx.clearCookies()
  await ctx.addCookies(cookies.filter((c) => !c.name.includes("session_data")))
}

async function scanButton(page: Page, slug: string) {
  await page.goto(`/${slug}/expenses`)
  await page.getByRole("button", { name: "New expense" }).first().click()
  const dialog = page.getByRole("dialog")
  await expect(dialog.getByLabel("Vendor")).toBeVisible()
  return dialog.getByRole("button", { name: "Scan receipt" })
}

// Uses the deny list (one workspace), so other tests keep scanning.
test("an admin switches receipt scanning off for one workspace and back", async ({
  page,
}) => {
  test.setTimeout(120_000)
  await signInAdmin(page)
  const slug = await createWorkspace(page, "Flag Studio")
  await expect(await scanButton(page, slug)).toBeVisible()

  await page.goto("/admin/features")
  await expect(
    page.getByRole("heading", { level: 1, name: "Features" })
  ).toBeVisible()
  const card = page.getByTestId("feature-receiptScanning")
  await card.getByLabel("Deny (workspace slugs)").fill(slug)
  await card.getByRole("button", { name: "Save" }).click()
  await expect(page.getByText("Receipt scanning saved")).toBeVisible()

  await card.getByLabel("Check a workspace").fill(slug)
  await card.getByRole("button", { name: "Check" }).click()
  await expect(card.getByTestId("feature-check")).toContainText(
    "doesn't have it. On the deny list"
  )

  await expect(await scanButton(page, slug)).toHaveCount(0)

  await page.goto("/admin/features")
  await card.getByLabel("Deny (workspace slugs)").fill("")
  await card.getByRole("button", { name: "Save" }).click()
  await expect(page.getByText("Receipt scanning saved")).toBeVisible()
  await expect(await scanButton(page, slug)).toBeVisible()
})
