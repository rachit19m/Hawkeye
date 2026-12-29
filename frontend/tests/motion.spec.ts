import { test, expect } from "@playwright/test"
import {
  motionGaps,
  trace,
  background,
  foreground,
} from "../src/services/motion"
const times = Array.from({ length: 32 }, (_, i) => i / 24)
const point = (i: number) => ({
  x: 100 + 3 * i,
  y: 30,
  frame: i,
  width: 36,
  height: 24,
  confidence: 0.75,
})
const first = { id: "1", detections: [0, 1, 2].map(point) }
const last = { id: "4", detections: [21, 22, 23].map(point) }
const gap = motionGaps([first, last], times, 1)[0]
const observations = () => times.map((_, i) => [{ x: point(i).x, y: 30 }])

test("two confirmed segments support motion only where the silhouette is observed", () => {
  const frames = observations()
  frames[8] = []
  frames[15].push({ x: 145, y: 36 })
  const result = trace(gap, frames, times, 1)
  expect(result).toHaveLength(16)
  expect(result.map((p) => p.frame)).not.toContain(8)
  expect(result.map((p) => p.frame)).not.toContain(15)
  expect(result[0]).toMatchObject({ frame: 3, id: "1", x: 109 })
  expect(result[0]).not.toHaveProperty("confidence")
})
test("a gap cannot join unrelated endpoints or cross an extended loss", () => {
  const frames = observations()
  const wrong = {
    ...gap,
    right: { ...gap.right, point: { ...point(21), x: 410 } },
  }
  expect(trace(wrong, frames, times, 1)).toEqual([])
  frames.fill([], 7, 15)
  expect(trace(gap, frames, times, 1)).toEqual([])
})
test("never bridge overlapping tracks, interleaved tracks, large targets or long gaps", () => {
  expect(motionGaps([first, { ...first, id: "2" }], times, 1)).toEqual([])
  expect(
    motionGaps(
      [{ ...first, detections: [...first.detections, point(25)] }, last],
      times,
      1,
    ),
  ).toEqual([])
  expect(motionGaps([first, last], times, 2)).toEqual([])
  expect(
    motionGaps(
      [first, last],
      times.map((t) => t * 15),
      1,
    ),
  ).toEqual([])
  expect(motionGaps([], times, 1)).toEqual([])
})
test("reject stationary clutter and large scene changes while retaining a moving dark patch", () => {
  const image = new Uint8Array(640 * 640).fill(180)
  for (let y = 0; y < 640; y++) image.fill(40, y * 640, y * 640 + 30)
  const bg = background(Array(7).fill(image))
  expect(foreground(bg, image)).toEqual([])
  expect(foreground(bg, new Uint8Array(image.length))).toEqual([])
  const next = image.slice()
  for (let y = 40; y < 50; y++) next.fill(20, y * 640 + 100, y * 640 + 110)
  expect(foreground(bg, next)).toEqual([{ x: 105, y: 45 }])
})
