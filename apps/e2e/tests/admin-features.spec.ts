import { expect, type Page, test } from "@playwright/test"

import { createWorkspace, signUpAndSignIn } from "../support/accounts"
import { api } from "../support/api"
import { enableTwoFactor } from "../support/db"

async function signInAdmin(page: Page, email = "features.admin@e2e.test") {
  await signUpAndSignIn(page, "Features Admin", email)
  await enableTwoFactor(email)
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

// Changes the flag for everyone; tests run one at a time, and it's put back.
test("an owner turns on a beta in Labs", async ({ page, browser }) => {
  test.setTimeout(120_000)
  await signInAdmin(page, "labs.admin@e2e.test")
  const adminSlug = await createWorkspace(page, "Labs Admin Studio")
  try {
    await page.goto("/admin/features")
    const card = page.getByTestId("feature-receiptScanning")
    await card.getByRole("combobox", { name: "Stage" }).click()
    await page.getByRole("option", { name: "Beta" }).click()
    await card.getByRole("checkbox", { name: "Open to Labs" }).click()
    await card.getByRole("button", { name: "Save" }).click()
    await expect(page.getByText("Receipt scanning saved")).toBeVisible()

    const owner = await (await browser.newContext()).newPage()
    await signUpAndSignIn(owner, "Labs Owner")
    const slug = await createWorkspace(owner, "Labs Studio")
    await expect(await scanButton(owner, slug)).toHaveCount(0)

    await owner.goto(`/${slug}/settings/labs`)
    const labs = owner.getByTestId("labs-receiptScanning")
    await expect(labs.getByText("Beta")).toBeVisible()
    await labs.getByRole("button", { name: "Turn on" }).click()
    await expect(owner.getByText("Receipt scanning turned on")).toBeVisible()
    await expect(labs.getByRole("button", { name: "Turn off" })).toBeVisible()

    const dialog = owner.getByRole("dialog")
    await expect(await scanButton(owner, slug)).toBeVisible()
    await expect(dialog.getByText("Beta", { exact: true })).toBeVisible()
  } finally {
    await api(page, adminSlug, "PUT", "/v1/admin/features/receiptScanning", {
      stage: "ga",
    })
  }
})
