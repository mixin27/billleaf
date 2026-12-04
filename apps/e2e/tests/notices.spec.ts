import { expect, type Page, test } from "@playwright/test"

import { createWorkspace, signUpAndSignIn } from "../support/accounts"
import { enableTwoFactor } from "../support/db"
import { WEB_URL } from "../support/env"

const ADMIN = "notices.admin@e2e.test"

async function signInAdmin(page: Page) {
  await signUpAndSignIn(page, "Notices Admin", ADMIN)
  await enableTwoFactor(ADMIN)
  // Drop Better Auth's cached session data so the API reads 2FA again.
  const ctx = page.context()
  const cookies = await ctx.cookies()
  await ctx.clearCookies()
  await ctx.addCookies(cookies.filter((c) => !c.name.includes("session_data")))
}

test("an admin posts a maintenance notice; visitors see it and can dismiss it", async ({
  page,
  browser,
}) => {
  await signInAdmin(page)
  await page.goto("/admin/notices")
  await expect(
    page.getByRole("heading", { level: 1, name: "Notices" })
  ).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Turn on maintenance mode" })
  ).toBeVisible()

  await page.getByRole("button", { name: "New notice" }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("Title").fill("Planned maintenance on Sunday")
  await dialog
    .getByLabel("Details (optional)")
    .fill("Billleaf will be down for about 30 minutes.")
  await dialog.getByRole("button", { name: "Create" }).click()
  await expect(page.getByText("Notice created")).toBeVisible()
  const row = page.getByRole("listitem").filter({
    hasText: "Planned maintenance on Sunday",
  })
  await expect(row.getByText("Showing", { exact: true })).toBeVisible()

  // "Email users" opens the email editor with the announcement filled in.
  await row.getByText("Email users").click()
  await expect(page).toHaveURL(/\/admin\/emails\/new\?/)
  await expect(page.getByLabel("Subject")).toHaveValue(
    "Planned maintenance on Sunday"
  )
  await expect(page.getByLabel("Message")).toHaveValue(
    /down for about 30 minutes/
  )

  // A visitor (signed out) sees the banner on the website and dismisses it.
  const visitor = await browser.newPage()
  await visitor.goto("/")
  const banner = visitor
    .getByRole("status")
    .filter({ hasText: "Planned maintenance on Sunday" })
  await expect(banner).toBeVisible()
  await expect(
    visitor.getByRole("contentinfo").getByRole("link", { name: "Status" })
  ).toHaveAttribute("href", "https://status.example.test")
  await banner.getByRole("button", { name: /Dismiss/ }).click()
  await expect(banner).toBeHidden()
  await visitor.reload()
  await expect(
    visitor.getByRole("link", { name: "Pricing" }).first()
  ).toBeVisible()
  await expect(banner).toBeHidden()
  await visitor.close()

  // Ending it takes it down for everyone.
  await page.goto("/admin/notices")
  await row.getByRole("button", { name: "End now" }).click()
  await expect(row.getByText("Ended", { exact: true })).toBeVisible()
})

test("the app shows the maintenance screen on a 503 and recovers by itself", async ({
  page,
}) => {
  await signUpAndSignIn(page, "Maintenance Viewer")
  await createWorkspace(page, "Maintenance Studio")

  // Billleaf goes into maintenance: every API call but the status check
  // answers 503 like the API's maintenance gate.
  let down = true
  const cors = {
    "access-control-allow-origin": WEB_URL,
    "access-control-allow-credentials": "true",
  }
  await page.route(/\/v1\/(?!public\/status)/, (route) =>
    down && route.request().method() !== "OPTIONS"
      ? route.fulfill({
          status: 503,
          contentType: "application/problem+json",
          headers: cors,
          body: JSON.stringify({
            type: "about:blank",
            title: "Down for maintenance",
            status: 503,
            detail: "Upgrading the database.",
            code: "maintenance",
            until: null,
          }),
        })
      : route.continue()
  )
  await page.route(/\/v1\/public\/status/, (route) =>
    down && route.request().method() !== "OPTIONS"
      ? route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: cors,
          body: JSON.stringify({
            notices: [],
            maintenance: {
              on: true,
              message: "Upgrading the database.",
              until: null,
            },
            statusUrl: null,
          }),
        })
      : route.continue()
  )
  await page.reload()

  const screen = page.getByRole("alertdialog", {
    name: "Down for maintenance",
  })
  await expect(screen).toBeVisible()
  await expect(screen.getByText("Upgrading the database.")).toBeVisible()
  await expect(
    screen.getByRole("link", { name: "Status page" })
  ).toHaveAttribute("href", "https://status.example.test")

  // Still down: Try again keeps the screen.
  await screen.getByRole("button", { name: "Try again" }).click()
  await expect(screen).toBeVisible()

  // Back up.
  down = false
  await screen.getByRole("button", { name: "Try again" }).click()
  await expect(screen).toBeHidden()
})
