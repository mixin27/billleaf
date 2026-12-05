import { expect, test } from "@playwright/test"

import { signUpAndSignIn } from "../support/accounts"
import { emailChoice, enableTwoFactor } from "../support/db"
import { API_URL, WEB_URL } from "../support/env"

const ADMIN = "push.admin@e2e.test"

test("a platform admin sends a test push and sees it in the log", async ({
  page,
}) => {
  await signUpAndSignIn(page, "Push Admin", ADMIN)
  await enableTwoFactor(ADMIN)
  const ctx = page.context()
  const cookies = await ctx.cookies()
  await ctx.clearCookies()
  await ctx.addCookies(cookies.filter((c) => !c.name.includes("session_data")))

  // A phone, as the mobile app registers it after sign-in.
  const reg = await page.request.post(`${API_URL}/v1/me/push-devices`, {
    headers: { origin: WEB_URL },
    data: {
      token: `ExponentPushToken[e2e-${Date.now()}]`,
      platform: "android",
      deviceName: "E2E Pixel",
      appVersion: "1.0.1",
    },
  })
  expect(reg.status(), await reg.text()).toBe(204)

  const { id } = await emailChoice(ADMIN)
  await page.goto(`/admin/users/${id}`)
  await expect(page.getByText("Devices (1)")).toBeVisible()
  await expect(page.getByText("E2E Pixel")).toBeVisible()
  await page.getByRole("button", { name: "Send test" }).click()
  await expect(page.getByRole("status")).toContainText("Sent.")

  await page.goto("/admin/notifications")
  await expect(
    page.getByRole("heading", { level: 1, name: "Notifications" })
  ).toBeVisible()
  await expect(page.getByText("Pushes per day").first()).toBeVisible()
  await expect(page.getByText("Android 1.0.1")).toBeVisible()

  await page.getByRole("tab", { name: "Log" }).click()
  await page.getByLabel("User email").fill(ADMIN)
  await expect(page.getByText(`Push Admin · ${ADMIN}`)).toBeVisible()
})
