import { expect, test } from "@playwright/test"

test("interactive flight review keeps measured scores, selection, playback and exports in sync", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.route("**/upload", (r) =>
    r.fulfill({ json: { saved_as: "flight.webm" } }),
  )
  await page.route("**/process/flight.webm", (r) =>
    r.fulfill({
      json: {
        status: "completed",
        frames_processed: 10,
        fps: 10,
        tracks: [
          { track_id: 1, detections: 3 },
          { track_id: 2, detections: 1 },
        ],
        movement_csv: "/outputs/run/flight.csv",
        audit_csv: "/outputs/run/audit.csv",
        annotated_video: "/outputs/run/flight.webm",
      },
    }),
  )
  await page.route("**/outputs/run/flight.csv*", (r) =>
    r.fulfill({
      contentType: "text/csv",
      body: [
        "frame,drone_id,center_x,center_y,width,height,confidence",
        "0,1,85,70,60,40,0.7",
        "0,2,240,90,60,42,0.6",
        "1,1,86,71,60,40,0.8",
        "5,1,90,75,60,40,0.9",
      ].join("\n"),
    }),
  )
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click()
  await page.goto("/")
  const clip = await page.evaluate(async () => {
    const c = document.createElement("canvas")
    c.width = 320
    c.height = 180
    const ctx = c.getContext("2d")!,
      stream = c.captureStream(10)
    const recorder = new MediaRecorder(stream, {
      mimeType: "video/webm;codecs=vp8",
    })
    const chunks: Blob[] = []
    recorder.ondataavailable = (e) => chunks.push(e.data)
    const done = new Promise<void>(
      (resolve) => (recorder.onstop = () => resolve()),
    )
    recorder.start()
    for (let i = 0; i < 11; i++) {
      ctx.fillRect(i * 5, 32, 10, 8)
      await new Promise((resolve) => setTimeout(resolve, 110))
    }
    recorder.stop()
    await done
    stream.getTracks().forEach((t) => t.stop())
    return Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()))
  })
  await page.route("**/outputs/run/flight.webm*", (r) =>
    r.fulfill({ contentType: "video/webm", body: Buffer.from(clip) }),
  )
  await page.route("**/outputs/run/flight.webm?download=true", (r) =>
    r.fulfill({
      contentType: "video/webm",
      headers: {"Content-Disposition": "attachment; filename=flight.webm"},
      body: Buffer.from(clip),
    }),
  )
  await click("Analyze video")
  await page
    .locator("input[type=file]")
    .setInputFiles({
      name: "flight.webm",
      mimeType: "video/webm",
      buffer: Buffer.from(clip),
    })
  await click("Start analysis")
  await click("Open Playback")
  const score = page.locator(".review-score")
  await expect(score).toHaveText("80.0%")
  await expect(page.locator(".review-stats")).toContainText("30.0%")
  await expect(
    page.locator(".confidence-plot path:last-child"),
  ).toHaveAttribute("d", /^M[^M]+M/)
  await click("Select ID 2")
  await expect(score).toHaveText("60.0%")
  await expect(
    page.getByRole("button", { name: "ID 2", exact: true }),
  ).toHaveAttribute("aria-pressed", "true")
  const toggle = page.getByRole("switch", { name: "Show overlays" })
  await toggle.click()
  await expect(page.locator(".drone-box")).toHaveCount(0)
  await toggle.click()
  await click("ID 1")
  const plot = page.getByRole("slider", { name: "Inspect confidence by frame" })
  await plot.focus()
  await plot.press("Home")
  await plot.press("ArrowRight")
  await expect(plot).toHaveAttribute("aria-valuetext", /80.0%/)
  await plot.press("ArrowRight")
  await expect(plot).toHaveAttribute("aria-valuetext", /No detection/)
  await plot.press("Enter")
  await expect(page.locator(".review-step")).toContainText("Frame 2 / 9")
  await click("Next frame")
  await expect(page.locator(".review-step")).toContainText("Frame 3 / 9")
  await click("Previous frame")
  await expect(page.locator(".review-step")).toContainText("Frame 2 / 9")
  await page.getByLabel("Playback speed").selectOption("0.5")
  await click("Play")
  await click("Pause")
  await page.getByText("Export", { exact: true }).click()
  await expect(
    page.getByRole("link", { name: "Download movement CSV" }),
  ).toHaveAttribute("href", /flight.csv/)
  await expect(
    page.getByRole("link", { name: "Download annotated video" }),
  ).toHaveAttribute("href", /flight.webm/)
  const annotation = page.waitForEvent("download")
  await page.getByRole("link", { name: "Download annotated video" }).click()
  expect((await annotation).suggestedFilename()).toBe("flight.webm")
  await page.getByText("Export", { exact: true }).click()
  const download = page.waitForEvent("download")
  await click("Download PDF")
  expect((await download).suggestedFilename()).toMatch(/\.pdf$/)
  await page.setViewportSize({ width: 320, height: 790 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  )
  await page.locator(".review-back").click()
  await expect(
    page.getByRole("button", { name: "Jump to video" }),
  ).toBeVisible()
  await expect(page.locator(".wheel")).toBeInViewport()

  // The Flight paths carousel entry used to bypass the redesigned player.
  await page.setViewportSize({width:1280,height:860})
  await click("Open Flight paths")
  await expect(page.getByRole("heading",{name:"Flight paths",exact:true})).toBeVisible()
  await expect(page.locator(".flight-room video")).toHaveCount(1)
  await expect(page.locator(".review-ids button")).toHaveCount(2)
  await expect(page.locator(".inspector .chart-line")).toHaveCount(1)
  await click("Show all tracks")
  await expect(page.locator(".inspector .chart-line")).toHaveCount(2)
  await click("Zoom in")
  await expect(page.getByLabel("Reset chart")).toHaveText("150%")
  await click("Select ID 2")
  await expect(score).toHaveText("60.0%")
  await click("Next frame")
  await expect(page.locator(".plot-key")).toContainText("No detection · frame 1")
  await click("ID 1")
  await expect(page.locator(".plot-key")).toContainText("Detected · frame 1")
  await click("Confidence")
  await expect(plot).toHaveAttribute("aria-valuenow","1")
  await expect(score).toHaveText("80.0%")
  await click("Next frame")
  await expect(plot).toHaveAttribute("aria-valuetext",/No detection/)
  await click("Flight path")
  await expect(page.locator(".plot-key")).toContainText("No detection · frame 2")
  await page.setViewportSize({width:320,height:790})
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320)
  await page.locator(".review-back").click()
  await expect(page.locator(".wheel")).toBeInViewport()
})
