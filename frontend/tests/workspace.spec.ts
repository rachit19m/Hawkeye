import {test, expect} from "@playwright/test"
import {readFile} from "node:fs/promises"
import {frameAt} from "../src/Review"
import {metrics} from "../src/report"
import type {AnalysisResult} from "../src/services/analysis"

test("variable frame times and detections stay distinct from motion estimates",()=>{
  const r={
    frameTimes:[0,.033,.08,.15],frameCount:4,
    analysisOptions:{confidenceThreshold:.5,persistenceFrames:10},
    tracks:[{id:"1",detections:[{frame:0,confidence:.75}]},{id:"2",detections:[{frame:0,confidence:.85}]}],
    motionEstimates:[{frame:1,id:"1"}]
  } as AnalysisResult
  expect(frameAt(r,.07)).toBe(1)
  expect(frameAt(r,.08)).toBe(2)
  expect(metrics(r)).toMatchObject({"Frames with detections":1,"Motion only":1,"Mean confidence":"80.0%"})
})

test("drop a recording, compare two runs and download a report",async({page})=>{
  const click=(name:string)=>page.getByRole("button",{name,exact:true}).click()
  await page.route("**/upload",r=>r.fulfill({json:{saved_as:"test.mp4"}}))
  await page.route("**/process/test.mp4",r=>r.fulfill({json:{status:"completed",frames_processed:12,tracks:[]}}))
  await page.goto("/")
  await click("Analyze video")
  await page.locator(".dropzone").evaluate(el=>{
    const dataTransfer=new DataTransfer()
    dataTransfer.items.add(new File(["fixture"],"test.mp4",{type:"video/mp4"}))
    el.dispatchEvent(new DragEvent("drop",{dataTransfer,bubbles:true}))
  })
  await click("Start analysis")
  await page.getByRole("heading", {name:"Flight review"}).waitFor()
  await page.locator('input[type="file"]').setInputFiles({name:"two.mp4",mimeType:"video/mp4",buffer:Buffer.from("fixture")})
  await click("Start analysis")
  await page.getByRole("heading", {name:"Flight review"}).waitFor()
  await click("Previous section");
  await click("Open History & logs")
  await page.getByRole("checkbox",{name:"Compare"}).first().check()
  await page.getByRole("checkbox",{name:"Compare"}).last().check()
  await expect(page.locator(".compare")).toContainText("Motion only")
  const download=page.waitForEvent("download")
  await page.getByRole("button",{name:"Download PDF"}).first().click()
  const pdf=await readFile(await (await download).path(),"ascii")
  expect(pdf.startsWith("%PDF-")).toBe(true)
  expect(pdf.endsWith("%%EOF\n")).toBe(true)
})
