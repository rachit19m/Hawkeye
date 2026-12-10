import { test, expect } from "@playwright/test";

test("validates uploads and surfaces API errors with the submitted options", async ({ page }) => {
  await page.route("http://127.0.0.1:8100/upload", route => route.fulfill({
    json: { saved_as: "example.webm" },
  }));
  await page.route("http://127.0.0.1:8100/process/example.webm", async route => {
    expect(route.request().postDataJSON()).toEqual({ confidence_threshold: 0.5, persistence_frames: 30 });
    await route.fulfill({ status: 400, json: { detail: "The uploaded video could not be opened." } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Video Analysis", exact: true }).click();
  const input = page.locator('input[type="file"]');
  await input.setInputFiles({ name: "empty.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(0) });
  await expect(page.getByRole("alert")).toHaveText("The selected video is empty.");
  await input.setInputFiles({ name: "example.webm", mimeType: "video/webm", buffer: Buffer.from("fixture") });
  await page.getByRole("button", { name: "Start analysis" }).click();
  await expect(page.getByRole("alert")).toHaveText("The uploaded video could not be opened.");
});

test("reset clears a pending analysis before a late result can appear", async ({ page }) => {
  let finishUpload!: () => void;
  const uploadPending = new Promise<void>(resolve => { finishUpload = resolve; });
  await page.route("http://127.0.0.1:8100/upload", async route => {
    await uploadPending;
    await route.fulfill({ json: { saved_as: "pending.mp4" } }).catch(() => {});
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Video Analysis", exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "pending.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from("fixture"),
  });
  const requested = page.waitForRequest(request => request.url().endsWith("/upload"));
  await page.getByRole("button", { name: "Start analysis" }).click();
  await requested;
  const canceled = page.waitForEvent("requestfailed", request => request.url().endsWith("/upload"));
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await canceled;
  finishUpload();
  await expect(page.getByText("Choose a prerecorded video")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start analysis" })).toBeDisabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
});
