import type { DetectionPoint, TrackResult } from "./analysis"

const size = 640
export type Center = { x: number; y: number }
export type MotionEstimate = Center & {
  frame: number
  width: number
  height: number
  id: string
}
type Anchor = { id: string; point: DetectionPoint }
export type Gap = { left: Anchor; right: Anchor }

export function motionGaps(
  tracks: TrackResult[],
  times: number[],
  scale: number,
): Gap[] {
  // Only a single, isolated subject. A simultaneous track makes the identity ambiguous.
  const anchors: Anchor[] = []
  let end = -1
  for (const t of tracks) {
    if (t.detections.length < 3 || t.detections[0].frame <= end) return []
    end = t.detections[t.detections.length - 1].frame
    for (const point of t.detections) anchors.push({ id: t.id, point })
  }
  const gaps: Gap[] = []
  for (let i = 1; i < anchors.length; i++) {
    const left = anchors[i - 1],
      right = anchors[i],
      a = left.point,
      b = right.point
    if (
      b.frame === a.frame + 1 ||
      times[b.frame] - times[a.frame] > 8 ||
      b.frame - a.frame > 480
    )
      continue
    if (!a.width || !b.width || !a.height || !b.height) continue
    const ratio = a.width / b.width
    if (
      Math.max(a.width, b.width, a.height, b.height) * scale > 60 ||
      ratio < 0.6 ||
      ratio > 1.65
    )
      continue
    gaps.push({ left, right })
  }
  return gaps
}

export function gray(image: Uint8ClampedArray) {
  const luma = new Uint8Array(size * size)
  for (let i = 0, k = 0; i < luma.length; i++, k += 4)
    luma[i] = (image[k] + 2 * image[k + 1] + image[k + 2]) >> 2
  return luma
}

// Temporal median removes the moving subject. Local minimum tolerates a pixel
// of camera shake on high-contrast edges. Only compact dark changes qualify.
export function background(samples: Uint8Array[]) {
  const median = new Uint8Array(size * size),
    values = new Uint8Array(samples.length)
  for (let i = 0; i < median.length; i++) {
    for (let j = 0; j < samples.length; j++) values[j] = samples[j][i]
    median[i] = values.sort()[values.length >> 1]
  }
  const low = new Uint8Array(median.length)
  for (let i = size + 1; i < low.length - size - 1; i++) {
    let m = 255
    for (let k = i - size; k <= i + size; k += size)
      m = Math.min(m, median[k - 1], median[k], median[k + 1])
    low[i] = m
  }
  return { median, low }
}

export function foreground(
  bg: ReturnType<typeof background>,
  image: Uint8Array,
) {
  const mask = new Uint8Array(image.length)
  let changed = 0
  for (let i = 0; i < image.length; i++) {
    if (Math.abs(bg.median[i] - image[i]) > 30) changed++
    if (bg.low[i] - image[i] > 28) mask[i] = 1
  }
  if (changed > image.length * 0.025) return []
  const centers: Center[] = []
  const stack: number[] = []
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue
    stack.push(i)
    mask[i] = 0
    let n = 0,
      sx = 0,
      sy = 0,
      x0 = size,
      y0 = size,
      x1 = 0,
      y1 = 0
    while (stack.length) {
      const p = stack.pop()!,
        x = p % size,
        y = Math.floor(p / size)
      sx += x
      sy += y
      n++
      x0 = Math.min(x, x0)
      x1 = Math.max(x, x1)
      y0 = Math.min(y, y0)
      y1 = Math.max(y, y1)
      for (let v = Math.max(0, y - 3); v <= Math.min(size - 1, y + 3); v++)
        for (let u = Math.max(0, x - 3); u <= Math.min(size - 1, x + 3); u++) {
          const k = v * size + u
          if (mask[k]) {
            mask[k] = 0
            stack.push(k)
          }
        }
    }
    if (
      n >= 9 &&
      n <= 600 &&
      x1 - x0 >= 2 &&
      y1 - y0 >= 2 &&
      x1 - x0 < 40 &&
      y1 - y0 < 36
    )
      centers.push({ x: sx / n + 0.5, y: sy / n + 0.5 })
  }
  return centers
}

// Follow measured centers from each end. A prediction is used for searching
// only and never becomes a reported observation.
function walk(
  a: DetectionPoint,
  b: DetectionPoint,
  frames: Center[][],
  times: number[],
  scale: number,
) {
  let x = a.x,
    y = a.y,
    last = a.frame,
    vx = 0,
    vy = 0
  const step = Math.sign(b.frame - a.frame)
  const seen = new Map<number, Center>()
  for (let i = a.frame + step; i !== b.frame; i += step) {
    const dt = Math.abs(times[i] - times[last])
    if (dt <= 0 || dt > 0.22) return
    const candidates = frames[i].filter(
      (p) =>
        Math.hypot(p.x - x - vx * dt, p.y - y - vy * dt) * scale < 8 + 120 * dt,
    )
    if (candidates.length !== 1) continue
    const p = candidates[0]
    vx = 0.5 * (vx + (p.x - x) / dt)
    vy = 0.5 * (vy + (p.y - y) / dt)
    x = p.x
    y = p.y
    last = i
    seen.set(i, p)
  }
  const dt = Math.abs(times[b.frame] - times[last])
  if (
    dt <= 0.22 &&
    Math.hypot(b.x - x - vx * dt, b.y - y - vy * dt) * scale < 8 + 120 * dt
  )
    return seen
}

export function trace(
  gap: Gap,
  frames: Center[][],
  times: number[],
  scale: number,
) {
  const a = gap.left.point,
    b = gap.right.point
  const forward = walk(a, b, frames, times, scale),
    back = walk(b, a, frames, times, scale)
  const points: MotionEstimate[] = []
  if (!forward || !back) return points
  for (const [frame, p] of forward) {
    if (back.get(frame) !== p) continue
    points.push({
      ...p,
      frame,
      id: gap.left.id,
      width: (a.width! + b.width!) / 2,
      height: (a.height! + b.height!) / 2,
    })
  }
  const moved = points.some(
    (p) => Math.hypot(p.x - a.x, p.y - a.y) * scale >= 6,
  )
  return (a.frame + 4 >= b.frame || moved) &&
    points.length >= 0.85 * (b.frame - a.frame - 1)
    ? points
    : []
}
