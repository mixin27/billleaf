import { expect, test } from "@playwright/test"

import {
  PASSWORD,
  signOutBrowser,
  uniqueEmail,
  uniqueSlug,
} from "../support/accounts"
import { WEB_URL } from "../support/env"
import { linkIn, waitForEmail } from "../support/mailpit"

test("sign up, verify the email from the inbox, and create a workspace", async ({
  page,
}) => {
  const email = uniqueEmail("signup")
  await page.goto("/sign-up")
  await page.getByLabel("Name").fill("Eve Owner")
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password").fill(PASSWORD)
  await page.getByRole("button", { name: "Create account" }).click()
  await expect(page).toHaveURL(/\/verify-email/)

  // The verification email (sent by the worker) signs you in.
  const mail = await waitForEmail(email, /verify|confirm/i)
  // The link opens the web app directly, never the API.
  const link = linkIn(mail, /verify-email/)
  expect(link.startsWith(`${WEB_URL}/verify-email/confirm?`)).toBe(true)
  await page.goto(link)
  await expect(page).toHaveURL(/\/onboarding/)

  await page.getByLabel("Business name").fill("Eve Studio")
  // The URL follows the name; a unique one lets a retry run again.
  await expect(page.getByLabel("URL")).toHaveValue("eve-studio")
  const slug = uniqueSlug("eve-studio")
  await page.getByLabel("URL").fill(slug)
  await page.getByRole("button", { name: "Create workspace" }).click()
  await expect(page).toHaveURL(new RegExp(`/${slug}`))
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()

  // Signing out and back in lands in the workspace.
  await signOutBrowser(page)
  await page.goto("/sign-in")
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password").fill(PASSWORD)
  await page.getByRole("button", { name: /sign in/i }).click()
  await expect(page).toHaveURL(new RegExp(`/${slug}`))
})
