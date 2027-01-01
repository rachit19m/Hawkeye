import { expect, test } from "@playwright/test"

test("guide and carousel support navigation, dragging, keyboard and empty results", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.route("**/upload", (r) =>
    r.fulfill({ json: { saved_as: "tiny.webm" } }),
  )
  await page.route("**/process/tiny.webm", (r) =>
    r.fulfill({
      json: { status: "completed", frames_processed: 16, tracks: [] },
    }),
  )
  await page.goto("/")
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click()
  await expect(page.locator(".result-deck")).toHaveCount(0)
  await click("How it works")
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Analyze video" })
    .click()
  await page
    .locator("input[type=file]")
    .setInputFiles({
      name: "tiny.webm",
      mimeType: "video/webm",
      buffer: Buffer.from("empty analysis"),
    })
  await click("Start analysis")
  const wheel = page.locator(".wheel")
  const active = wheel.locator("[aria-current=true]")
  await expect(active).toHaveText(/Playback/)
  const nav = page.getByRole("navigation", {name: "Workspace navigation"})
  await expect(nav).toHaveCount(0)
  await click("Settings")
  await expect(nav).toBeVisible()
  await click("View results")
  await expect(nav).toHaveCount(0)
  await click("Next section")
  await expect(active).toContainText("No tracks detected")
  await wheel.press("ArrowRight")
  await expect(active).toContainText("Payload review")
  await wheel.press("Enter")
  await expect(page.locator(".payload")).toContainText(
    "No measured drone boxes",
  )
  await click("View results")
  await expect(active).toContainText("Payload review")
  await page.setViewportSize({ width: 390, height: 844 })
  const bounds = (await wheel.boundingBox())!
  await page.mouse.move(290, bounds.y + 65)
  await page.mouse.down()
  await page.mouse.move(110, bounds.y + 65, { steps: 6 })
  await page.mouse.up()
  await expect(active).toContainText("Dataset & model")
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  )
  await click("Previous section")
  await expect(active).toContainText("Payload review")
  await click("Jump to video")
  await expect(page.locator("#analysis-workspace")).toBeInViewport()
  await click("Reset")
  await expect(wheel).toHaveCount(0)
  await expect(nav).toBeVisible()
  await expect(nav.locator("[aria-current=page]")).toHaveText("Video Analysis")
})
