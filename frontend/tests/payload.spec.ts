import { test, expect } from "@playwright/test"
import { readFile } from "node:fs/promises"
import {
  indexDetections,
  samplePoints,
  summarize,
  quality,
  type Review,
} from "../src/services/payload"
import type { AnalysisResult } from "../src/services/analysis"

const box = { x: 110, y: 80, width: 100, height: 50 }
test("measured boxes retain display ID, segment and overlap without motion frames", () => {
  const d = { ...box, frame: 1, confidence: 0.8 }
  const result = {
    tracks: [
      { id: "1", detections: [d] },
      { id: "2", detections: [{ ...d, x: 156 }] },
      {
        id: "3",
        detections: [
          { ...d, frame: 4 },
          { ...d, width: undefined, frame: 5 },
        ],
      },
    ],
    reidLinks: { "3": 1 },
    motionEstimates: [{ ...d, frame: 2, id: "1" }],
  } as unknown as AnalysisResult
  const grouped = indexDetections(result)
  expect([...grouped.keys()]).toEqual(["1", "2"])
  expect([...samplePoints(grouped.get("1")!).keys()]).toEqual([1, 4])
  expect(grouped.get("1")?.map((p) => p.segment)).toEqual(["1", "3"])
  expect(grouped.get("2")![0].crowded).toBe(true)
  expect(indexDetections().size).toBe(0)
  const pixels = {
    data: new Uint8ClampedArray(400),
    width: 10,
    height: 10,
  } as ImageData
  expect(
    quality({ ...box, y: 170, width: 8 }, 300, 240, true, pixels).flags,
  ).toEqual([
    "Too small",
    "Limited view around drone",
    "Overlapping tracks",
    "Low contrast",
    "Low detail",
  ])
})

test("support requires consistent separated views of the same segment", () => {
  const a: Review = {
    track: "1",
    segment: "1",
    frame: 1,
    seconds: 0,
    flags: [],
    crop: box,
    drone: box,
    decision: "clear",
  }
  const b = { ...a, frame: 11, seconds: 0.4 }
  expect(summarize([a, b]).decision).toBe("clear")
  expect(
    summarize([a, b, { ...b, segment: "2", frame: 40, seconds: 1 }])
      .supportingFrames,
  ).toBe(2)
  for (const change of [
    { flags: ["blur"] },
    { seconds: 0.1 },
    { segment: "2" },
    { frame: 1 },
  ]) {
    expect(summarize([a, { ...b, ...change }]).supportingFrames).toBe(0)
  }
  expect(
    summarize([a, { ...b, decision: "suspected", attachment: box }]).conflict,
  ).toBe(true)
  expect(
    summarize(
      [a, b].map((x) => ({ ...x, decision: "suspected", attachment: box })),
    ).decision,
  ).toBe("suspected")
})

test("manual boxes survive results-only history and stay separate from AI in the export", async ({
  page,
}) => {
  await page.route("**/upload", (r) =>
    r.fulfill({ json: { saved_as: "fixture.webm" } }),
  )
  await page.route("**/process/fixture.webm", (r) =>
    r.fulfill({
      json: {
        status: "completed",
        frames_processed: 10,
        tracks: [
          { track_id: 1, detections: 2 },
          { track_id: 2, detections: 1 },
        ],
        movement_csv: "/outputs/run/input.csv",
      },
    }),
  )
  await page.route("**/outputs/run/input.csv", (r) =>
    r.fulfill({
      contentType: "text/csv",
      body: "frame,drone_id,center_x,center_y,width,height,confidence\n0,1,110,80,100,50,0.9\n5,1,110,80,100,50,0.9\n0,2,280,80,12,8,0.9\n",
    }),
  )
  await page.goto("/")
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click()
  await click("Payload Assessment")
  await expect(page.locator(".payload")).toContainText("Analyze a recording")
  await click("Video Analysis")
  const data = await page.evaluate(async () => {
    const c = document.createElement("canvas")
    c.width = 320
    c.height = 180
    const ctx = c.getContext("2d")!
    const stream = c.captureStream(10)
    const recorder = new MediaRecorder(stream, {
      mimeType: "video/webm;codecs=vp8",
    })
    const chunks: Blob[] = []
    recorder.ondataavailable = (e) => chunks.push(e.data)
    const done = new Promise<void>(
      (resolve) => (recorder.onstop = () => resolve()),
    )
    recorder.start()
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = "white"
      ctx.fillRect(0, 0, 320, 180)
      ctx.fillStyle = "black"
      ctx.fillRect(80 + i, 66, 60, 30)
      await new Promise((resolve) => setTimeout(resolve, 110))
    }
    recorder.stop()
    await done
    stream.getTracks().forEach((t) => t.stop())
    return Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()))
  })
  await page
    .locator("input[type=file]")
    .setInputFiles({
      name: "fixture.webm",
      mimeType: "video/webm",
      buffer: Buffer.from(data),
    })
  await page.locator("video").evaluate(async (v: HTMLVideoElement) => {
    await v.play()
    v.pause()
  })
  await click("Start analysis")
  await page.getByText("Download PDF", { exact: true }).waitFor()
  await click("Payload Assessment")
  const panel = page.locator(".payload")
  await expect(panel.locator(".pe-strip button")).toHaveCount(2)
  await click("2×")
  await expect(panel.locator(".pe-crop")).toHaveAttribute("data-draw","false")
  await click("1×")
  const b = (await panel.locator(".pe-crop").boundingBox())!
  await page.mouse.move(b.x + b.width * 0.45, b.y + b.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width * 0.55, b.y + b.height * 0.65)
  await page.mouse.up()
  await expect(panel.locator(".pe-box")).toBeVisible()
  await panel.locator(".pe-strip button").last().click()
  const next = (await panel.locator(".pe-crop").boundingBox())!
  await page.mouse.move(next.x+next.width*.45,next.y+next.height*.5)
  await page.mouse.down()
  await page.mouse.move(next.x+next.width*.55,next.y+next.height*.65)
  await page.mouse.up()
  await expect(panel).toContainText("2 supporting frames")
  const support = page.waitForEvent("download")
  await click("Export review JSON")
  const doc = JSON.parse(await readFile(await (await support).path(),"utf8"))
  expect(doc.manual.supportingFrameIds).toEqual([0,5])
  expect(doc.ai).toMatchObject({confidence:null,decision:"insufficient",supportingFrames:0})
  expect(doc.frames.every((f:{source:string})=>f.source==="measured")).toBe(true)
  await click("No visible payload")
  await expect(panel).toContainText("Reviews disagree")
  await page.getByLabel("Payload track").selectOption("2")
  await expect(panel).toContainText("Too small")
  await expect(panel.getByText("No visible payload")).toBeDisabled()
  await expect(panel).toContainText("0 reviewed")
  await page.reload()
  await click("View history")
  await click("View analysis")
  await click("Payload Assessment")
  await expect(panel).toContainText("Results only")
  const download = page.waitForEvent("download")
  await click("Export review JSON")
  const dataOut = JSON.parse(
    await readFile(await (await download).path(), "utf8"),
  )
  expect(dataOut.ai).toMatchObject({
    confidence: null,
    decision: "insufficient",
  })
  expect(dataOut.manual.reviews[0].attachment.width).toBeCloseTo(18, 0)
  expect(dataOut.manual.decision).toBe("insufficient")
  expect(dataOut.frames).toEqual([])
  expect(JSON.stringify(dataOut)).not.toContain("data:image")
})

test("manual support stays within a track and checks relative attachment positions", () => {
  const a: Review = {
    track:"1",segment:"1",flags:[],decision:"suspected",frame:0,seconds:0,
    crop:{x:0,y:0,width:400,height:220},drone:box,
    attachment:{x:145,y:120,width:22,height:20},
  }
  const moved = {...a,frame:9,seconds:.3,drone:{...box,x:200},attachment:{...a.attachment!,x:235}}
  expect(summarize([a,moved]).supportingFrameIds).toEqual([0,9])
  expect(summarize([a,{...moved,track:"2"}]).decision).toBe("insufficient")
  expect(summarize([a,{...moved,attachment:a.attachment}])).toMatchObject({
    decision:"insufficient",supportingFrames:0,mismatch:true,
  })
  expect(summarize([a,{...moved,attachment:{...moved.attachment,x:395}}]).supportingFrames).toBe(0)
  expect(summarize([a,moved,{...moved,frame:10,seconds:.32}]).supportingFrames).toBe(2)
})
