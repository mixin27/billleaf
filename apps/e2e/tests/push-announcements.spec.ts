import { expect, test } from "@playwright/test"

import { createWorkspace, signUpAndSignIn } from "../support/accounts"
import { enableTwoFactor } from "../support/db"
import { API_URL, WEB_URL } from "../support/env"

const ADMIN = "announce.admin@e2e.test"

test("a platform admin sends a push announcement to a workspace and its bell shows it", async ({
  page,
  browser,
}) => {
  // Someone with a workspace, on the web only (no phone).
  const member = await (await browser.newContext()).newPage()
  await signUpAndSignIn(member, "Announce Member")
  const slug = await createWorkspace(member, "Announce Studio")
  await member.goto(`/${slug}`)

  await signUpAndSignIn(page, "Announce Admin", ADMIN)
  await enableTwoFactor(ADMIN)
  const ctx = page.context()
  const cookies = await ctx.cookies()
  await ctx.clearCookies()
  await ctx.addCookies(cookies.filter((c) => !c.name.includes("session_data")))
  // The admin's phone, for the test push.
  const reg = await page.request.post(`${API_URL}/v1/me/push-devices`, {
    headers: { origin: WEB_URL },
    data: {
      token: `ExponentPushToken[e2e-announce-${Date.now()}]`,
      platform: "ios",
      deviceName: "E2E iPhone",
      appVersion: "1.0.2",
    },
  })
  expect(reg.status(), await reg.text()).toBe(204)

  await page.goto("/admin/notifications?tab=announcements")
  await page.getByRole("link", { name: "New announcement" }).click()
  await expect(page).toHaveURL(/\/admin\/notifications\/announcements\/new$/)

  await page.getByLabel("To").click()
  await page.getByRole("option", { name: "Members of workspaces" }).click()
  await page.getByLabel("Workspaces").fill(slug)
  await expect(page.getByText("Reaches 1 person")).toBeVisible()
  await expect(page.getByText("0 with the app on a phone")).toBeVisible()

  await page.getByLabel("Title").fill("Maintenance tonight")
  await page
    .getByLabel("Text")
    .fill("Billleaf is down for 10 minutes at 02:00 UTC.")
  await expect(page.getByText("19/50")).toBeVisible()

  // The test goes to the admin's own phone.
  await page.getByRole("button", { name: "Send to my devices" }).click()
  await expect(page.getByText("Test sent to your phones")).toBeVisible()
  await expect(page).toHaveURL(
    /\/admin\/notifications\/announcements\/[0-9a-f-]{36}$/
  )

  await page.getByRole("button", { name: "Send…" }).click()
  await page.getByRole("button", { name: "Send to 1 person" }).click()
  await expect(page.getByText("In the bell")).toBeVisible()

  // The member's bell shows it, from Billleaf.
  const bell = member.getByRole("button", { name: /^Notifications/ })
  await expect(bell).toHaveAccessibleName("Notifications, 1 unread", {
    timeout: 15_000,
  })
  await bell.click()
  const item = member.getByRole("button", { name: /Maintenance tonight/ })
  await expect(item).toContainText("Billleaf")
  await item.click()
  await expect(bell).toHaveAccessibleName("Notifications, none unread")
  expect(member.url()).toContain(`/${slug}`)

  // The report counts the read.
  await page.reload()
  await expect(page.getByText("100% read it")).toBeVisible()
})
