import { createHmac } from "node:crypto"

import { expect, test } from "@playwright/test"

import {
  createWorkspace,
  PASSWORD,
  signUpAndSignIn,
  uniqueEmail,
} from "../support/accounts"
import { emailChoice } from "../support/db"
import { apiEnv } from "../support/env"

/** The link in product news (see apps/api/.../unsubscribe-token.ts). */
function unsubscribeLink(userId: string) {
  const sig = createHmac("sha256", apiEnv.BETTER_AUTH_SECRET!)
    .update(`unsubscribe:marketing:${userId}`)
    .digest("base64url")
    .slice(0, 32)
  return `/unsubscribe?token=${encodeURIComponent(`${userId}.${sig}`)}`
}

test("product news is opt-in at sign-up", async ({ page }) => {
  const email = uniqueEmail("news")
  await page.goto("/sign-up")
  await page.getByLabel("Name").fill("Nora News")
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password").fill(PASSWORD)
  const optIn = page.getByRole("checkbox", { name: /product news/i })
  await expect(optIn).not.toBeChecked()
  await optIn.check()
  await page.getByRole("button", { name: "Create account" }).click()
  await expect(page).toHaveURL(/\/verify-email/)
  expect((await emailChoice(email)).marketing).toBe(true)
})

test("turn product news on in your account, then unsubscribe from a link", async ({
  page,
}) => {
  const email = await signUpAndSignIn(page, "Una Subscribe")
  const slug = await createWorkspace(page, "Una Studio")

  await page.goto(`/${slug}/account`)
  const box = page.getByRole("checkbox", { name: /product news/i })
  await expect(box).not.toBeChecked()
  await box.click()
  await expect(page.getByText("You'll get product news")).toBeVisible()
  await page.reload()
  await expect(
    page.getByRole("checkbox", { name: /product news/i })
  ).toBeChecked()

  // The unsubscribe link works without signing in.
  const { id } = await emailChoice(email)
  await page.context().clearCookies()
  await page.goto(unsubscribeLink(id))
  await expect(
    page.getByText(/Stop product news and tips going to u\*\*\*@/)
  ).toBeVisible()
  await page.getByRole("button", { name: "Unsubscribe" }).click()
  await expect(page.getByText(/won't get product news/)).toBeVisible()
  expect((await emailChoice(email)).marketing).toBe(false)

  // A forged link says so.
  await page.goto(unsubscribeLink(id).replace(/.{6}$/, "AAAAAA"))
  await expect(
    page.getByText("This unsubscribe link isn't valid")
  ).toBeVisible()
})
