import { expect, test } from "@playwright/test"
import { numberTracks } from "../src/services/trackIds"
import { reviewGroups } from "../src/returnReview"

test("only confirmed tracks consume numbers and each video starts at 1", () => {
  for (const id of ["6", "112"]) {
    const ids = numberTracks([{ id }], {})
    expect(ids.display(id)).toBe("1")
    expect(ids.segment(id)).toBe("1")
    expect(ids.reidLinks).toEqual({})
  }
  expect(numberTracks([], {}).reidLinks).toEqual({})
})

test("return segments stay separate for review without skipping display numbers", () => {
  const tracks = ["6", "8", "4", "20"].map(id => ({ id }))
  const ids = numberTracks(tracks, { 8: 6 })
  expect(tracks.map(t => ids.display(t.id))).toEqual(["1", "1", "2", "3"])
  expect(ids.reidLinks).toEqual({ 4: 1 })
  const segments = tracks.map(({ id }, frame) => ({
    rawId: id, id: ids.segment(id),
    detections: [{ frame, x: 10, y: 20, confidence: 0.7 }],
  }))
  const groups = reviewGroups(segments, new Map([["4", "1"]]))
  expect(groups.map(g => g.id)).toEqual(["1", "2", "3"])
  expect(groups[0].detections.map(d => d.rawId)).toEqual(["6", "8"])
  expect(reviewGroups(segments, new Map())).toHaveLength(4)
})

test("sidebar, trajectory and audit distinguish visible ID 1 from raw ID 6", async ({ page }) => {
  await page.route("**/upload", r => r.fulfill({json:{saved_as:"tiny.mp4"}}))
  await page.route("**/process/tiny.mp4", r => r.fulfill({json:{
    status:"completed", frames_processed:2, fps:24, movement_csv:"/outputs/run/tiny.csv",
    tracks:[{track_id:1,raw_id:6,detections:1},{track_id:2,raw_id:9,detections:1}],
    reid_links:{"2":1},
  }}))
  await page.route("**/outputs/run/tiny.csv", r => r.fulfill({contentType:"text/csv",
    body:"frame,drone_id,center_x,center_y,width,height,confidence,reid_id,raw_id\n0,1,10,20,8,6,0.9,1,6\n1,2,11,20,8,6,0.9,1,9"}))
  const click = (name:string) => page.getByRole("button",{name,exact:true}).click()
  await page.goto("/")
  await click("Video Analysis")
  await page.locator('input[type=file]').setInputFiles({name:"tiny.mp4",mimeType:"video/mp4",buffer:Buffer.from("fixture")})
  await click("Start analysis")
  await expect(page.getByText("Frame 0 · ID 1")).toBeVisible()
  await page.getByLabel("Summarize raw track").selectOption("2")
  await expect(page.getByText(/FULL CLIP · ID 1 \(estimated, raw 9\)/)).toBeVisible()
  await click("Tracking & Trajectory")
  await expect(page.getByText(/REVIEW ID 1 · RAW TRACKS 6, 9/)).toBeVisible()
})
