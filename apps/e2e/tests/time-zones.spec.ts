import { expect, test } from "@playwright/test"

import { createWorkspace, signUpAndSignIn } from "../support/accounts"
import { api } from "../support/api"

const hhmm = (iso: string, tz: string) =>
  new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: tz,
  }).format(new Date(iso))

test.describe("in Yangon", () => {
  test.use({ timezoneId: "Asia/Yangon" })

  test("a new workspace starts on the browser's time zone, and times show in it", async ({
    page,
  }) => {
    await signUpAndSignIn(page, "Yangon Owner")
    const slug = await createWorkspace(page, "Yangon Studio")
    const profile = await api(page, slug, "GET", "/v1/workspace")
    expect(profile.timezone).toBe("Asia/Yangon")

    // An hour that ended a minute ago, so it's today wherever you are.
    const end = new Date(Date.now() - 60_000)
    end.setUTCSeconds(0, 0)
    const start = new Date(end.getTime() - 3_600_000)
    await api(page, slug, "POST", "/v1/time-entries", {
      description: "Zone check",
      startedAt: start.toISOString(),
      endedAt: end.toISOString(),
    })
    const range = `${hhmm(start.toISOString(), "Asia/Yangon")} – ${hhmm(end.toISOString(), "Asia/Yangon")}`
    await page.goto(`/${slug}/time`)
    await expect(page.getByText(range).first()).toBeVisible()

    // The settings picker shows it, labelled with its offset.
    await page.goto(`/${slug}/settings/general`)
    await expect(page.locator("#timezone")).toContainText("(UTC+06:30) Yangon")
  })
})

test("an owner on UTC is offered their own time zone", async ({
  page,
  browser,
}) => {
  // Made in a UTC browser: the workspace stays on UTC.
  await signUpAndSignIn(page, "Utc Owner")
  const slug = await createWorkspace(page, "Utc Studio")
  expect((await api(page, slug, "GET", "/v1/workspace")).timezone).toBe("UTC")
  await expect(page.getByText(/shows times in UTC/)).toHaveCount(0)

  // Opened from Yangon: the banner offers to switch.
  const yangon = await browser.newContext({
    storageState: await page.context().storageState(),
    timezoneId: "Asia/Yangon",
  })
  const there = await yangon.newPage()
  await there.goto(`/${slug}`)
  await expect(there.getByText("Utc Studio shows times in UTC.")).toBeVisible()
  await there.getByRole("button", { name: "Switch" }).click()
  await expect(
    there.getByText("Times now show in (UTC+06:30) Yangon")
  ).toBeVisible()
  await expect(there.getByText(/shows times in UTC/)).toHaveCount(0)
  expect((await api(there, slug, "GET", "/v1/workspace")).timezone).toBe(
    "Asia/Yangon"
  )
  await yangon.close()
})
