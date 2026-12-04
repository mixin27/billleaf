import { expect, test } from "@playwright/test"

import { createWorkspace, signUpAndSignIn } from "../support/accounts"

// A PNG by its signature; the e2e API runs the fake scanner
// (RECEIPT_SCANNER=fake), which doesn't read pixels.
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 1),
])

test("scanning a receipt fills the new expense and attaches the file", async ({
  page,
}) => {
  await signUpAndSignIn(page, "Receipt Scanner")
  const slug = await createWorkspace(page, "Scan Studio")
  await page.goto(`/${slug}/expenses`)
  await page.getByRole("button", { name: "New expense" }).first().click()
  const dialog = page.getByRole("dialog")
  await expect(
    dialog.getByRole("button", { name: "Scan receipt" })
  ).toBeVisible()
  await expect(
    dialog.getByText("5 left this month.", { exact: false })
  ).toBeVisible()

  await dialog.getByLabel("Receipt to scan").setInputFiles({
    name: "receipt.png",
    mimeType: "image/png",
    buffer: PNG,
  })
  await expect(dialog.getByLabel("Vendor")).toHaveValue("City Mart")
  await expect(dialog.getByLabel(/^Amount/)).toHaveValue(/^12500(\.00)?$/)
  await expect(dialog.getByLabel("Reference")).toHaveValue("R-1001")
  await expect(dialog.getByText("from receipt").first()).toBeVisible()
  await expect(dialog.getByText("receipt.png (scanned)")).toBeVisible()
  await expect(
    dialog.getByText("4 left this month.", { exact: false })
  ).toBeVisible()

  await dialog.getByRole("button", { name: "Record expense" }).click()
  await expect(page.getByText("Expense recorded")).toBeVisible()
  await expect(page.getByText("City Mart").first()).toBeVisible()
  await expect(
    page.getByText("receipt", { exact: false }).first()
  ).toBeVisible()
})
