import { expect, test } from "@playwright/test"
import { associate, duplicate, updateMotion } from "../src/services/association"

const box = (x: number, frame = 0) => ({
  x,
  y: 35,
  width: 24,
  height: 24,
  confidence: 0.8,
  frame,
})
const track = (x: number, vx = 0) => ({ last: box(x), time: 0, vx, vy: 0 })

test("assigns nearby drones together even if the first detection could fit both", () => {
  const a = track(30),
    b = track(48)
  const found = associate([a, b], [box(38), box(20)], 0.04)
  expect(found[0]).toBe(b)
  expect(found[1]).toBe(a)
  expect(associate([a, b], [box(20), box(38)], 0.04)).toEqual([a, b])
})

test("motion maintains IDs through a brief gap and crossing", () => {
  const a = track(30, 100),
    b = track(54, -100)
  expect(associate([a, b], [], 0.08)).toEqual([])
  const left = box(34, 5),
    right = box(50, 5)
  expect(associate([a, b], [left, right], 0.2)).toEqual([b, a])
  updateMotion(a, right, 0.2)
  updateMotion(b, left, 0.2)
  expect(associate([a, b], [box(54), box(30)], 0.24)).toEqual([a, b])
  expect(associate([a, b], [box(54)], 2)).toEqual([undefined])
})

test("a simultaneous drone gets its own ID and cross-scale copies are suppressed", () => {
  const a = track(30)
  expect(associate([a], [box(30), box(45)], 0.04)).toEqual([a, undefined])
  expect(duplicate(box(30), { ...box(31), width: 36, height: 36 })).toBe(true)
  expect(duplicate(box(30), box(45))).toBe(false)
})

test("a returning object can reclaim its location without stealing the visible neighbor", () => {
  const absent = track(60),
    present = track(90)
  updateMotion(present, box(85), 0.8)
  expect(associate([absent, present], [box(84), box(62)], 0.85)).toEqual([
    present,
    absent,
  ])
  expect(associate([absent], [box(94)], 0.85)).toEqual([undefined])
})

const established = (x: number, vx = 0) => ({
  ...track(x, vx),
  detections: [box(x, 0), box(x, 1), box(x, 2)],
})

test("a sharp reversal after missed frames keeps the old ID and a visible neighbor", () => {
  const turning = established(70, 240)
  const other = established(135)
  const reversed = box(62, 6)
  const matches = associate([turning, other], [box(135, 6), reversed], 0.14)
  expect(matches[0]).toBe(other)
  expect(matches[1]).toBe(turning)
  updateMotion(turning, reversed, 0.14)
  expect(turning.vx).toBeLessThan(0)
  expect(associate([turning], [box(59, 7)], 0.18)[0]).toBe(turning)
})

test("a turn in place can narrow the silhouette then widen it again", () => {
  const turning = established(50)
  const profile = { ...box(51, 3), width: 9 }
  expect(associate([turning], [profile], 0.04)[0]).toBe(turning)
  updateMotion(turning, profile, 0.04)
  expect(associate([turning], [box(50, 4)], 0.08)[0]).toBe(turning)
})

test("turn recovery declines ambiguous, stale and distant candidates", () => {
  const a = established(50)
  const b = established(58)
  const profile = { ...box(53, 3), width: 9 }
  expect(associate([a, b], [profile], 0.04)).toEqual([undefined])
  expect(associate([a], [profile, { ...profile, x: 46 }], 0.04)).toEqual([undefined, undefined])
  expect(associate([a], [profile], 0.8)).toEqual([undefined])
  expect(associate([a], [{ ...profile, x: 75 }], 0.04)).toEqual([undefined])
  expect(associate([a], [profile, box(50)], 0.04)).toEqual([undefined, a])
})

test("a brief landing-gear detection cannot take the body ID at a turn", () => {
  const body = (frame: number) => ({
    ...box(225, frame), y: 78, width: 146, height: 88,
  })
  const drone = { ...established(225), last: body(163), time: 163/24,
    detections: [body(161), body(162), body(163)] }
  const gear = { ...box(227, 164), y: 112, width: 91, height: 47 }
  const first = associate([drone], [gear], 164/24)
  expect(first[0]).toBeUndefined()
  const transient = { ...track(227), last: gear, time: 164/24 }
  for (const boxes of [[gear, body(165)], [body(165), gear]]) {
    const result = associate([drone, transient], boxes, 165/24)
    expect(result[boxes.indexOf(gear)]).toBe(transient)
    expect(result.find((_, i) => boxes[i] !== gear)).toBe(drone)
  }
  expect(associate([drone], [body(166)], 166/24)[0]).toBe(drone)
})

test("a centered scale change keeps its ID and a smaller neighbor remains independent", () => {
  const drone = established(50)
  const smaller = { ...box(50), width: 15, height: 14 }
  expect(associate([drone], [smaller], 0.04)[0]).toBe(drone)
  const neighbor = { ...established(60), last: { ...smaller, x: 60 } }
  const found = associate([drone, neighbor], [neighbor.last, box(50)], 0.04)
  expect(found).toEqual([neighbor, drone])
})
