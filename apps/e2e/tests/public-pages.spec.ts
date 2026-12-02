import { expect, test } from "@playwright/test"

/**
 * Pages people reach without an account must never bounce to sign-in:
 * the legal pages, and shared time reports that clients open.
 */
const pages = [
  { path: "/privacy", heading: "Privacy Policy" },
  { path: "/terms", heading: "Terms of Service" },
  // An unknown token still opens the report page (which says so).
  { path: "/share/time/not-a-real-token", heading: null },
]

for (const p of pages)
  test(`${p.path} opens without signing in`, async ({ page }) => {
    await page.goto(p.path)
    await expect(page).toHaveURL(new RegExp(`${p.path}$`))
    if (p.heading)
      await expect(
        page.getByRole("heading", { level: 1, name: p.heading })
      ).toBeVisible()
    else await expect(page.getByText("This link doesn't work")).toBeVisible()
  })
