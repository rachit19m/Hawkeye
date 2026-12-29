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
