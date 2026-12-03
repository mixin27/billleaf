import { expect, test } from "@playwright/test"

import { signUpAndSignIn } from "../support/accounts"
import { enableTwoFactor } from "../support/db"
import { waitForEmail } from "../support/mailpit"

const ADMIN = "platform.admin@e2e.test"

test("a platform admin writes an email, previews it and sends a test", async ({
  page,
}) => {
  await signUpAndSignIn(page, "Platform Admin", ADMIN)
  await enableTwoFactor(ADMIN)
  // Drop Better Auth's cached session data so the API reads 2FA again.
  const ctx = page.context()
  const cookies = await ctx.cookies()
  await ctx.clearCookies()
  await ctx.addCookies(cookies.filter((c) => !c.name.includes("session_data")))

  await page.goto("/admin/emails")
  await expect(
    page.getByRole("heading", { level: 1, name: "Emails" })
  ).toBeVisible()
  await page.getByRole("link", { name: "New email" }).click()
  await expect(page).toHaveURL(/\/admin\/emails\/new$/)

  // Everyone with a verified email: at least the admin.
  await expect(page.getByText(/Reaches \d+ (person|people)/)).toBeVisible()
  await page.getByLabel("Subject").fill("Planned maintenance on Sunday")
  await page
    .getByLabel("Message")
    .fill("Billleaf will be **down for 30 minutes** on Sunday at 02:00 UTC.")

  // The preview renders the Markdown in the email layout.
  const preview = page.frameLocator('iframe[title="Email preview"]')
  await expect(preview.locator("strong")).toHaveText("down for 30 minutes")
  await expect(
    preview.getByText("service announcement because you have a Billleaf")
  ).toBeVisible()

  await page.getByRole("button", { name: "Send me a test" }).click()
  await expect(page.getByText("Test sent to your email")).toBeVisible()
  await expect(page).toHaveURL(/\/admin\/emails\/[0-9a-f-]{36}$/)
  const mail = await waitForEmail(ADMIN, /\[Test\] Planned maintenance/)
  expect(mail.html).toContain("<strong>down for 30 minutes</strong>")

  // The draft is listed.
  await page.goto("/admin/emails")
  await expect(page.getByText("Planned maintenance on Sunday")).toBeVisible()
  await expect(page.getByText("Draft")).toBeVisible()
})
