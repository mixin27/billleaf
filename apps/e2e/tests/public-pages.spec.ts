import { expect, test } from "@playwright/test"

/**
 * Pages people reach without an account: the app stores link to the legal,
 * contact and account-deletion pages, and clients open shared time reports.
 * None may bounce to sign-in.
 */
const pages = [
  { path: "/privacy", heading: "Privacy Policy" },
  { path: "/terms", heading: "Terms of Service" },
  { path: "/contact", heading: "Contact us" },
  { path: "/account-deletion", heading: "Delete your account" },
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

test("the footer links to contact and the legal pages", async ({ page }) => {
  await page.goto("/pricing")
  const footer = page.locator("footer")
  for (const name of ["Terms", "Privacy", "Contact"])
    await expect(footer.getByRole("link", { name })).toBeVisible()
})
