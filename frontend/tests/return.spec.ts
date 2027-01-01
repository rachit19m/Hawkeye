import {test, expect} from "@playwright/test";
import {readFile} from "node:fs/promises";

for (const auto of [true,false]) test("review preserves raw IDs and gaps, automatic matching " + auto, async ({page}) => {
  await page.route("**/upload", r => r.fulfill({json:{saved_as:"return.mp4"}}));
  await page.route("**/process/return.mp4", r => r.fulfill({json:{
    reid_links:auto ? {"3":1} : undefined, status:"completed", frames_processed:30, movement_csv:"/outputs/run/return.csv",
    tracks:[1,2,3].map(track_id => ({track_id, detections:2}))
  }}));
  await page.route("**/outputs/run/return.csv", r => r.fulfill({contentType:"text/csv",body:[
    "frame,drone_id,center_x,center_y,width,height,confidence",
    "0,1,10,20,8,6,0.9","1,1,12,20,8,6,0.8",
    "1,2,11,22,8,6,0.8","2,2,12,24,8,6,0.9",
    "17,3,18,20,8,6,0.8","18,3,16,20,8,6,0.9"
  ].join("\n")}));
  const click = (name:string) => page.getByRole("button",{name,exact:true}).click();
  await page.goto("/");
  await click("Video Analysis");
  await page.locator('input[type=file]').setInputFiles({name:"return.mp4",mimeType:"video/mp4",buffer:Buffer.from("fixture")});
  const loaded = page.waitForResponse("**/return.csv");
  await click("Start analysis");
  await loaded;
  await click("Open Flight paths");
  if (auto) {
    await expect(page.getByText(/Automatic Re-ID · Estimated/)).toBeVisible();
    await expect(page.getByText(/RAW TRACKS 1, 3/)).toBeVisible();
    await click("Separate linked tracks");
  }
  const choices = page.getByLabel("Possible return");
  await expect(choices.locator("option")).toHaveCount(2);
  await expect(choices).toContainText("nearby, similar size");
  await choices.selectOption("3");
  await expect(page.getByText(/15 missing frames/)).toBeVisible();
  await click("Link under ID 1");
  await expect(page.locator(".chart-line")).toHaveAttribute("d",/^M[^M]+M/);
  await click("Hawkeye home");
  await click("Tracking & Trajectory");
  await expect(page.getByText(/RAW TRACKS 1, 3/)).toBeVisible();
  await click("Frame detections");
  const download = page.waitForEvent("download");
  await click("Download CSV");
  const csv = await readFile(await (await download).path(),"utf8");
  expect(csv).toContain("17,18,20,8,6,0.8,3,1");
  expect(csv.split("\n")).toHaveLength(5);
  await click("Separate linked tracks");
  await expect(page.getByRole("group",{name:"Select track"}).getByRole("button")).toHaveCount(3);
});
