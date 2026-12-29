import type { DetectionPoint } from "./analysis"

export type Box = DetectionPoint & { width: number; height: number }
type Motion = {
  last: Box
  time: number
  vx: number
  vy: number
  detections?: readonly DetectionPoint[]
}

export function duplicate(a: Box, b: Box) {
  const span = (x: number, w: number, y: number, h: number) =>
    Math.max(0, Math.min(x + w / 2, y + h / 2) - Math.max(x - w / 2, y - h / 2))
  const area =
    span(a.x, a.width, b.x, b.width) * span(a.y, a.height, b.y, b.height)
  const smaller = Math.min(a.width * a.height, b.width * b.height)
  return (
    area / (a.width * a.height + b.width * b.height - area) > 0.55 ||
    (area > 0.65 * smaller &&
      Math.hypot(a.x - b.x, a.y - b.y) < 0.32 * Math.max(a.width, b.width))
  )
}

// A textured background continuing through the box boundary is weak evidence.
// Measure the outer ring separately so propellers inside the box don't count.
export function isolated(image: Uint8ClampedArray, box: Box) {
  const { x, y, width: w, height: h } = box
  let outer = 0,
    edges = 0,
    inner = 0,
    contrast = 0
  for (let j = 0; j < 24; j++) {
    const row = Math.floor(y + ((j - 11.5) * h) / 24)
    let previous: number | undefined
    for (let i = 0; i < 24; i++) {
      const col = Math.floor(x + ((i - 11.5) * w) / 24)
      if (row < 0 || row >= 640 || col < 0 || col >= 640) continue
      const k = (row * 640 + col) * 4
      const gray = (image[k] + 2 * image[k + 1] + image[k + 2]) / 4
      if (previous !== undefined) {
        const delta = Math.abs(previous - gray)
        if (i <= 3 || i >= 21 || j < 3 || j >= 21) {
          outer++
          if (delta > 16) edges++
        } else {
          inner++
          if (delta > 16) contrast++
        }
      }
      previous = gray
    }
  }
  return (
    contrast >= 3 && edges / outer < Math.max(0.055, (contrast / inner) * 0.7)
  )
}

// A second scale sometimes detects only a peripheral part (e.g. the skids).
// Keep that observation separate for a few frames. Otherwise the predicted
// center follows the part and a new track claims the returning full box.
function partialView(t: Motion, b: Box, time: number) {
  const dt = time - t.time
  if (dt < 0 || dt > 0.18 || (t.detections?.length ?? 0) < 3) return false
  const a = t.last
  if (b.width > 0.75 * a.width || b.height > 0.75 * a.height ||
      b.width * b.height > 0.45 * a.width * a.height) return false
  const offset = Math.max(
    Math.abs(b.x - a.x - dt * t.vx) / a.width,
    Math.abs(b.y - a.y - dt * t.vy) / a.height,
  )
  return offset >= 0.25 && offset <= 0.55
}

function affinity(t: Motion, b: Box, time: number) {
  const a = t.last,
    dt = time - t.time
  const ratio = Math.max(
    a.width / b.width,
    b.width / a.width,
    a.height / b.height,
    b.height / a.height,
  )
  if (ratio > 2.2 || dt < 0 || dt > 1 || partialView(t, b, time)) return 0
  const horizon = Math.min(dt, 0.15)
  const distance = Math.hypot(
    b.x - a.x - horizon * t.vx,
    b.y - a.y - horizon * t.vy,
  )
  const size = Math.max(12, (a.width + b.width + a.height + b.height) / 4)
  const error = distance / size
  if (error > 0.72 + Math.min(0.5, dt * 2)) return 0
  if (
    dt > 0.45 &&
    (Math.hypot(b.x - a.x, b.y - a.y) > size * 0.85 || ratio > 1.7)
  )
    return 0
  return 2.2 - error - 0.25 * (ratio - 1) - dt
}

// A turn can invalidate the velocity estimate or briefly show a narrow profile.
// Only recover an established track when both the location and scale still fit.
function nearLastCenter(a: Box, b: Box) {
  const span = Math.min(Math.hypot(a.width, a.height), Math.hypot(b.width, b.height))
  return Math.hypot(a.x - b.x, a.y - b.y) <= 0.38 * span
}

function compatibleTurn(a: Box, b: Box) {
  const scale = Math.hypot(a.width, a.height) / Math.hypot(b.width, b.height)
  const area = (a.width * a.height) / (b.width * b.height)
  return scale >= 0.65 && scale <= 1.54 && area >= 0.3 && area <= 3.33
}

// Rectangular Hungarian assignment. Each observation can choose an unused
// track or a zero-weight dummy column. No observation is fabricated in gaps.
export function associate<T extends Motion>(
  tracks: T[],
  boxes: Box[],
  time: number,
) {
  const active = tracks.filter((t) => time - t.time <= 1)
  const weights = boxes.map((b) => active.map((t) => affinity(t, b, time)))
  const n = boxes.length,
    m = active.length + n
  const u = new Float64Array(n + 1),
    v = new Float64Array(m + 1)
  const owner = new Int32Array(m + 1),
    from = new Int32Array(m + 1)
  for (let i = 1; i <= n; i++) {
    owner[0] = i
    let j = 0
    const cost = new Float64Array(m + 1).fill(Infinity),
      used = new Uint8Array(m + 1)
    do {
      used[j] = 1
      const row = owner[j]
      let delta = Infinity,
        next = 0
      for (let k = 1; k <= m; k++)
        if (!used[k]) {
          const d = -(weights[row - 1][k - 1] ?? 0) - u[row] - v[k]
          if (d < cost[k]) {
            cost[k] = d
            from[k] = j
          }
          if (cost[k] < delta) {
            delta = cost[k]
            next = k
          }
        }
      for (let k = 0; k <= m; k++) {
        if (used[k]) {
          u[owner[k]] += delta
          v[k] -= delta
        } else cost[k] -= delta
      }
      j = next
    } while (owner[j])
    do {
      owner[j] = owner[from[j]]
      j = from[j]
    } while (j)
  }
  const result = Array<T | undefined>(n).fill(undefined)
  active.forEach((track, j) => {
    const i = owner[j + 1] - 1
    if (i >= 0 && weights[i][j] > 0) result[i] = track
  })
  // Respect all original matches. Count even matched neighbors when checking
  // ambiguity, so a crowded crossing cannot trigger the turn fallback.
  const assigned = new Set(result)
  boxes.forEach((box, i) => {
    if (result[i]) return
    const nearby = active.filter((t) => nearLastCenter(t.last, box))
    if (nearby.length !== 1) return
    const track = nearby[0]
    const gap = time - track.time
    if (assigned.has(track) || (track.detections?.length ?? 0) < 3 ||
        gap <= 0 || gap > 0.3 || partialView(track, box, time) ||
        !compatibleTurn(track.last, box)) return
    if (boxes.some((other, j) => i !== j && nearLastCenter(track.last, other))) return
    result[i] = track
    assigned.add(track)
  })
  return result
}

export function updateMotion(t: Motion, b: Box, time: number) {
  const dt = time - t.time
  if (dt > 0) {
    const dx = b.x - t.last.x, dy = b.y - t.last.y
    const reversed = dx * t.vx + dy * t.vy < 0 &&
      Math.hypot(dx - t.vx * dt, dy - t.vy * dt) > 0.5 * Math.hypot(b.width, b.height)
    const weight = dt > 0.15 || reversed ? 1 : 0.6
    t.vx = (1 - weight) * t.vx + (weight * dx) / dt
    t.vy = (1 - weight) * t.vy + (weight * dy) / dt
  }
  t.last = b
  t.time = time
}

// Compare consecutive normalized patches. A coherent silhouette surrounded
// by a quieter border is stronger evidence than a crop of a textured edge.
export class TrackEvidence {
  private previous?: Float32Array
  private coherent = 0
  private supported = 0
  private strong = 0
  private count = 0

  observe(image: Uint8ClampedArray, b: Box, dx: number, dy: number) {
    const patch = new Float32Array(576),
      ring: number[] = []
    let sum = 0
    for (let j = 0; j < 24; j++)
      for (let i = 0; i < 24; i++) {
        const x = Math.floor(
          Math.max(dx, Math.min(639 - dx, b.x + ((i - 11.5) * b.width) / 24)),
        )
        const y = Math.floor(
          Math.max(dy, Math.min(639 - dy, b.y + ((j - 11.5) * b.height) / 24)),
        )
        const k = (640 * y + x) * 4
        const value = (image[k] + 2 * image[k + 1] + image[k + 2]) / 4
        patch[j * 24 + i] = value
        sum += value
        if (i < 3 || j < 3 || i >= 21 || j >= 21) ring.push(value)
      }
    const median = ring.sort((a, b) => a - b)[126]
    const clutter = ring.filter((v) => Math.abs(v - median) > 32).length / 252
    let norm = 0,
      inside = 0,
      center = 0
    for (let i = 0; i < 576; i++) {
      if (Math.abs(patch[i] - median) > 32) {
        inside++
        if (i % 24 >= 7 && i % 24 < 17 && i >= 168 && i < 408) center++
      }
      patch[i] -= sum / 576
      norm += patch[i] ** 2
    }
    const deviation = Math.sqrt(norm / 576)
    const support =
      clutter < 0.12 &&
      center >= 15 &&
      inside / 576 > clutter + 0.035 &&
      deviation > 12
    if (support) this.supported++
    if (b.confidence >= 0.8) this.strong++
    if (norm > 0) {
      const length = Math.sqrt(norm)
      for (let i = 0; i < 576; i++) patch[i] /= length
      const prev = this.previous
      if (prev) this.coherent += patch.reduce((s, x, i) => s + x * prev[i], 0)
    }
    this.previous = patch
    this.count++
    return support
  }

  confirmed(frameCount: number) {
    const n = this.count
    if (n < Math.min(frameCount, 3)) return false
    const stable = n === 1 || this.coherent / (n - 1) >= (n <= 5 ? 0.68 : 0.61)
    return (
      (stable && this.supported >= n * 0.4) ||
      this.strong >= Math.max(3, n * 0.5)
    )
  }
}
