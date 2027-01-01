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

test("shows the selected track's assessment and its run settings", async ({ page }) => {
  await page.route("http://127.0.0.1:8100/upload", route => route.fulfill({
    json: { saved_as: "tracks.mp4" },
  }));
  await page.route("http://127.0.0.1:8100/process/tracks.mp4", route => route.fulfill({
    json: {
      status: "completed",
      frames_processed: 5, fps: 25, audit_csv: "/outputs/run/audit.csv",
      analysis_options: { confidence_threshold: 0.2, persistence_frames: 4 },
      tracks: [
        { track_id: 1, detections: 5, assessment: "TRACK PERSISTENT" },
        { track_id: 2, detections: 1, assessment: "SHORT TRACK" },
      ],
      movement_csv: "/outputs/run/movement.csv",
    },
  }));
  await page.route("http://127.0.0.1:8100/outputs/run/movement.csv", route => route.fulfill({
    contentType: "text/csv",
    body: "frame,drone_id,center_x,center_y,width,height,confidence\n0,2,10,20,8,6,0.8\n1,1,20,20,8,6,0.9\n",
  }));
  await page.goto("/");
  await page.getByRole("button", { name: "Video Analysis", exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "tracks.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from("fixture"),
  });
  await page.getByRole("button", { name: "Start analysis" }).click();
  await page.getByRole("button",{name:"Open Playback"}).click();
  await page.getByText("Track details",{exact:true}).click();
  await page.getByText("Analysis configuration",{exact:true}).click();
  await expect(page.getByText("SHORT TRACK", { exact: true })).toBeVisible();
  await expect(page.getByText("The track was detected in 1 frames against a threshold of 4.")).toBeVisible();
  await expect(page.getByText("0.20", { exact: true })).toBeVisible();
  await expect(page.getByText("Frame 0 · ID 2")).toBeVisible();
  await page.getByText("Export",{exact:true}).click();
  await expect(page.getByRole("link",{name:"Download frame audit CSV"})).toHaveAttribute("href",/audit.csv/);
  await page.keyboard.press("Escape");
  await page.getByRole("button",{name:"ID 1",exact:true}).click();
  await expect(page.getByText("TRACK PERSISTENT",{exact:true})).toBeVisible();
  await expect(page.getByText("The track was detected in 5 frames against a threshold of 4.")).toBeVisible();
  await page.getByRole("button", { name: "Next section" }).click();
  await page.getByRole("button", { name: "Open Payload review" }).click();
  await expect(page.getByText("Parcel comparison")).toBeVisible();
  await expect(page.getByLabel("Parcel source")).toHaveAttribute("src", /^blob:/);
  await expect(page.getByText("SHORT TRACK", { exact: true })).toBeVisible();
});

test("retries a busy backend without another upload and switches video previews", async ({ page }) => {
  let uploads = 0;
  let attempts = 0;
  await page.route("http://127.0.0.1:8100/upload", route => {
    uploads++;
    return route.fulfill({ json: { saved_as: "retry.mp4" } });
  });
  await page.route("http://127.0.0.1:8100/process/retry.mp4", route => {
    attempts++;
    if (attempts === 1) return route.fulfill({ status: 503, json: { detail: "Busy" } });
    return route.fulfill({
      json: { status: "completed", frames_processed: 1, annotated_video: "/outputs/run/retry.mp4" },
    });
  });
  await page.route("http://127.0.0.1:8100/outputs/run/retry.mp4", route => route.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "Video Analysis", exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "retry.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from("fixture"),
  });
  const start = page.getByRole("button", { name: "Start analysis" });
  await start.click();
  await expect(page.getByRole("alert")).toContainText("Another video is being analyzed");
  await start.click();
  await expect(page.getByText("Annotated result", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Show source video" }).click();
  await expect(page.getByText("Source video", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Show annotated result" }).click();
  await expect(page.getByText("Annotated result", { exact: true })).toBeVisible();
  expect(uploads).toBe(1);
  expect(attempts).toBe(2);
});

test("offers playback retry without clearing the selected file", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Video Analysis", exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "unplayable.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from("not playable media"),
  });
  const retry = page.getByRole("button", { name: "Retry playback" });
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(retry).toBeVisible();
  await expect(page.getByText("unplayable.mp4", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Start analysis" })).toBeEnabled();
});
