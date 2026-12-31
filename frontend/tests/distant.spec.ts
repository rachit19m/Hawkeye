import { expect, test } from "@playwright/test"
import {
  silhouettes,
  paths,
  supportedRuns,
  inspectTiles,
  enhanceTiles,
} from "../src/services/distant"
import type { VideoSampleSink } from "mediabunny"

const times = Array.from({ length: 120 }, (_, i) => i / 24)
const points = times.map((_, i) => ({ x: 130 + i, y: 200, w: 10, h: 6, n: 24 }))
const hits = (indices: number[]) =>
  new Map(
    indices.map((i) => [
      i,
      { ...points[i], width: 26, height: 14, frame: i, confidence: 0.65 },
    ]),
  )

test("a compact spot is a proposal, and multiple spots stay ambiguous", () => {
  const image = new Uint8ClampedArray(640 * 640 * 4).fill(160)
  function draw(cx: number) {
    for (let y = 300; y < 305; y++)
      for (let x = cx; x < cx + 8; x++) image[(y * 640 + x) * 4 + 1] = 40
  }
  expect(silhouettes(image, 0, 140)).toEqual([])
  draw(220)
  expect(silhouettes(image, 0, 140)).toHaveLength(1)
  draw(290)
  expect(silhouettes(image, 0, 140)).toHaveLength(2)
})
test("stationary specks, short bursts and large jumps cannot seed a path", () => {
  expect(
    paths(
      points.map(() => points[0]),
      times,
    ),
  ).toHaveLength(0)
  expect(paths(points.slice(0, 10), times)).toHaveLength(0)
  expect(
    paths(
      points.map((p, i) => (i % 2 ? points[0] : points[119])),
      times,
    ),
  ).toHaveLength(0)
  const parts = paths(
    points.map((p, i) => (i === 60 ? undefined : p)),
    times,
  )
  expect(parts.map((p) => p.length)).toEqual([60, 59])
})
test("require repeated model checks and split a sustained loss of support", () => {
  const path = paths(points, times)[0]
  expect(supportedRuns(path, hits([3, 54]), times)).toEqual([])
  expect(supportedRuns(path, hits([2, 3, 4, 5, 6]), times)).toEqual([])
  const runs = supportedRuns(
    path,
    hits([2, 6, 9, 11, 18, 93, 99, 105, 110, 116]),
    times,
  )
  expect(runs.map((r) => [r[0].frame, r.at(-1)?.frame])).toEqual([
    [0, 18],
    [93, 119],
  ])
})
test("magnified views map back to the right source frame and honor threshold", async () => {
  const segment = paths(points, times)[0].slice(0, 3)
  const sink = {
    async *samples() {
      for (const _ of segment) yield { draw() {}, close() {} }
    },
  } as unknown as VideoSampleSink
  const ctx = {
    save() {},
    restore() {},
    fillRect() {},
    beginPath() {},
    rect() {},
    clip() {},
    getImageData() {
      return { data: [] }
    },
  } as unknown as CanvasRenderingContext2D
  const boxes = await inspectTiles(
    sink,
    ctx,
    [segment],
    0,
    0,
    0.5,
    async () => ({
      count: 5,
      raw: new Float32Array([
        80, 244, 400, 240, 300, 80, 80, 80, 240, 240, 28, 40, 30, 40, 40, 21,
        30, 20, 30, 30, 0.6, 0.9, 0.49, 0.8, 0.98,
      ]),
    }),
  )
  expect([...boxes.keys()]).toEqual([0, 2])
  expect(boxes.get(0)).toMatchObject({
    frame: 0,
    x: 132,
    y: 200,
    width: 20,
    height: 15,
  })
  expect(boxes.get(2)).toMatchObject({ frame: 2, x: 132, y: 200 })
})

test("faint scan keeps a small outline only when surrounded by quiet pixels", () => {
  const image = new Uint8ClampedArray(640 * 640 * 4).fill(200)
  for (let i = 0; i < 4; i++) image[(300 * 640 + 270 + i) * 4 + 1] = 120
  for (const y of [299, 301]) image[(y * 640 + 271) * 4 + 1] = 178
  expect(silhouettes(image, 0, 140)).toEqual([])
  expect(silhouettes(image, 0, 140, true)).toMatchObject([{ w: 4, h: 3, n: 6 }])
  for (let y = 200; y < 400; y++) image[(y * 640 + 273) * 4 + 1] = 30
  expect(silhouettes(image, 0, 140, true)).toEqual([])
})

test("contrast is local to each populated tile and preserves alpha", () => {
  const image = new Uint8ClampedArray(640 * 640 * 4).fill(200)
  const center = (80 * 640 + 80) * 4
  image[center + 1] = 180
  for (let y = 0; y < 160; y++) {
    image.fill(125, (y * 640 + 160) * 4, (y * 640 + 320) * 4)
  }
  enhanceTiles(image, 2)
  expect([...image.slice(center, center + 4)]).toEqual([102, 102, 102, 200])
  expect(image[center + 4]).toBe(192)
  expect(image[center + 160 * 4]).toBe(192)
  expect(image[center + 320 * 4]).toBe(200)
})

test("a longer estimate requires continuous smooth motion and model support", () => {
  const path = paths(points, times)[0]
  const anchors = hits([0, 3, 6, 9, 12, 15, 76, 80, 85, 90, 95, 100, 110])
  expect(supportedRuns(path, anchors, times)).toHaveLength(2)
  const smooth = supportedRuns(path, anchors, times, true)
  expect(smooth).toHaveLength(1)
  expect(smooth[0]).toHaveLength(120)
  expect(supportedRuns(path, new Map(), times, true)).toEqual([])
  const bent = path.map(p => p.frame === 40 ? { ...p, y: p.y + 6 } : p)
  expect(supportedRuns(bent, anchors, times, true)).toHaveLength(2)
  const longLoss = hits([0, 3, 6, 9, 12, 15, 95, 99, 103, 108, 115])
  expect(supportedRuns(path, longLoss, times, true)).toHaveLength(2)
})
