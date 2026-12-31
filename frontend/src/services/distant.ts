import type { Box } from "./association"
import type { VideoSampleSink } from "mediabunny"

// Work in the 640-square detector canvas. Compare a dark center with
// the surrounding green channel to reject textured patches and long edges.
export function silhouettes(image: Uint8ClampedArray, dx: number, dy: number, faint = false) {
  const contrast = faint ? 18 : 24
  const minArea = faint ? 6 : 8
  const values = new Uint8Array(640 * 640)
  for (let i = 0; i < values.length; i++) values[i] = image[i * 4 + 1]
  const result: { x: number; y: number; w: number; h: number; n: number }[] = []
  for (let y = Math.ceil(dy) + 12; y < 628 - dy; y++)
    for (let x = Math.ceil(dx) + 12, i = y * 640 + x; x < 628 - dx; x++, i++) {
      const threshold = values[i] + 34
      if (
        values[i - 8] <= threshold ||
        values[i + 8] <= threshold ||
        values[i - 5120] <= threshold ||
        values[i + 5120] <= threshold
      )
        continue
      if (result.some((q) => Math.abs(x - q.x) < 10 && Math.abs(y - q.y) < 10))
        continue
      let low = 255,
        high = 0
      for (let k = -10; k <= 10; k++) {
        for (const j of [
          i - 6400 + k,
          i + 6400 + k,
          i + 640 * k - 10,
          i + 640 * k + 10,
        ]) {
          low = Math.min(low, values[j])
          high = Math.max(high, values[j])
        }
      }
      if (high - low > 26 || low <= values[i] + 28) continue
      let sx = 0,
        sy = 0,
        n = 0,
        x0 = 10,
        x1 = -10,
        y0 = 10,
        y1 = -10
      for (let v = -9; v <= 9; v++)
        for (let u = -9; u <= 9; u++) {
          if (values[i + 640 * v + u] + contrast >= low) continue
          n++
          sx += u
          sy += v
          x0 = Math.min(x0, u)
          x1 = Math.max(x1, u)
          y0 = Math.min(y0, v)
          y1 = Math.max(y1, v)
        }
      const w = x1 - x0 + 1,
        h = y1 - y0 + 1
      if (
        n < minArea ||
        n > 70 ||
        w < 4 ||
        h < 3 ||
        w > 15 ||
        h > 12 ||
        Math.abs(sx / n) > 5 ||
        Math.abs(sy / n) > 5
      )
        continue
      result.push({ x: x + sx / n + 0.5, y: y + sy / n + 0.5, w, h, n })
      if (result.length > 1) return result
    }
  return result
}

type Spot = ReturnType<typeof silhouettes>[number]
type Sample = Spot & { frame: number }
// Only consider a single uninterrupted moving silhouette. Static specks,
// sudden jumps, cuts and competing objects cannot extend the same track.
export function paths(spots: (Spot | undefined)[], times: number[]) {
  const accepted: Sample[][] = []
  let path: Sample[] = []
  function finish() {
    if (
      path.length >= 12 &&
      times[path.at(-1)!.frame] - times[path[0].frame] >= 0.7 &&
      path.some((p) => Math.hypot(p.x - path[0].x, p.y - path[0].y) > 15)
    )
      accepted.push(path)
    path = []
  }
  spots.forEach((c, frame) => {
    const prev = path.at(-1)
    if (!c) {
      finish()
      return
    }
    if (prev) {
      const dt = times[frame] - times[prev.frame]
      if (
        dt <= 0 ||
        dt > 0.15 ||
        Math.hypot(c.x - prev.x, c.y - prev.y) > 3 + 165 * dt ||
        Math.max(c.n / prev.n, prev.n / c.n) > 2.5
      )
        finish()
    }
    path.push({ ...c, frame })
  })
  finish()
  return accepted
}

// The green channel is also used for silhouette measurements. Estimate the
// local sky level outside the target, then stretch the contrast of each tile
// independently. Only the detector input changes, never the displayed video.
export function enhanceTiles(pixels: Uint8ClampedArray, count: number) {
  const stride = 640 * 4
  const r = 16
  for (let tile = 0; tile < count; tile++) {
    const x = (tile % 4) * 160 + 80
    const y = Math.floor(tile / 4) * 160 + 80
    const center = y * stride + x * 4 + 1
    const background = (pixels[center - r * 4] + pixels[center + r * 4] +
      pixels[center - r * stride] + pixels[center + r * stride]) / 4
    for (let v = -80; v < 80; v++) {
      const start = center + v * stride - 80 * 4
      for (let i = start; i < start + 160 * 4; i += 4) {
        const value = (pixels[i] - background) * 4.5 + 192
        pixels[i - 1] = pixels[i] = pixels[i + 1] = value
      }
    }
  }
}

// Pack sixteen views per inference. Map each detection
// back through its own tile and require agreement with the measured center.
export async function inspectTiles(
  sink: VideoSampleSink,
  ctx: CanvasRenderingContext2D,
  paths: Sample[][],
  dx: number,
  dy: number,
  threshold: number,
  predict: (
    image: Uint8ClampedArray,
  ) => Promise<{ raw: Float32Array; count: number }>,
  signal?: AbortSignal,
  faint = false,
) {
  const hits = new Map<number, Box>()
  const candidates = paths.flat()
  if (!candidates.length) return hits
  const zoom = faint ? [1.15, 1.45, 1.75, 2.1] : [1.4, 2]
  let batch: Sample[] = []
  async function flush() {
    const pixels = ctx.getImageData(0, 0, 640, 640).data
    if (faint) enhanceTiles(pixels, batch.length * zoom.length)
    const { raw, count } = await predict(pixels)
    for (let i = 0; i < count; i++) {
      const confidence = raw[4 * count + i]
      if (confidence < threshold) continue
      const u = raw[i],
        v = raw[count + i],
        col = Math.floor(u / 160),
        row = Math.floor(v / 160)
      const tile = col + 4 * row,
        c = batch[Math.floor(tile / zoom.length)]
      if (!c || col < 0 || col > 3 || row < 0 || row > 3) continue
      const z = zoom[tile % zoom.length],
        x = (u - col * 160 - 80) / z,
        y = (v - row * 160 - 80) / z
      const width = raw[2 * count + i] / z,
        height = raw[3 * count + i] / z
      if (
        Math.hypot(x, y) > 5 ||
        width < c.w ||
        height < c.h ||
        width > 45 ||
        height > 38
      )
        continue
      if ((hits.get(c.frame)?.confidence ?? 0) < confidence)
        hits.set(c.frame, {
          frame: c.frame,
          x: c.x + x,
          y: c.y + y,
          width,
          height,
          confidence,
        })
    }
    batch = []
  }
  let frame = 0,
    index = 0
  for await (const sample of sink.samples()) {
    try {
      signal?.throwIfAborted()
      const c = candidates[index]
      if (!c) break
      if (frame++ !== c.frame) continue
      if (!batch.length) {
        ctx.fillStyle = "#727272"
        ctx.fillRect(0, 0, 640, 640)
      }
      for (const [k, z] of zoom.entries()) {
        const tile = zoom.length * batch.length + k
        const u = (tile % 4) * 160 + 80,
          v = Math.floor(tile / 4) * 160 + 80
        ctx.save()
        ctx.beginPath()
        ctx.rect(u - 79, v - 79, 158, 158)
        ctx.clip()
        sample.draw(
          ctx,
          u - (c.x - dx) * z,
          v - (c.y - dy) * z,
          (640 - 2 * dx) * z,
          (640 - 2 * dy) * z,
        )
        ctx.restore()
      }
      batch.push(c)
      index++
    } finally {
      sample.close()
    }
    if (batch.length * zoom.length === 16) await flush()
  }
  if (batch.length) await flush()
  return hits
}

// Split when detector support is lost for too long. Only measurements from
// the model carry confidence. The other frames retain their silhouette centers.
export function supportedRuns(
  path: Sample[],
  hits: Map<number, Box>,
  times: number[],
  faint = false,
) {
  // The wider time window is only for a continuously observed faint shape.
  // Reject a size change or a center more than two canvas pixels away
  // from its time-weighted neighbors. Never fill missing silhouette frames.
  function continuous(start: number, end: number) {
    if (!faint) return false
    const offset = path[0].frame
    let min = Infinity, max = 0
    for (let i = start; i <= end; i++) {
      const p = path[i - offset]
      if (!p || p.frame !== i) return false
      min = Math.min(min, p.n)
      max = Math.max(max, p.n)
      if (max > 3 * min) return false
      if (i === start || i === end) continue
      const a = path[i - offset - 1], b = path[i - offset + 1]
      if (!b) return false
      const t = (times[i] - times[i-1]) / (times[i+1] - times[i-1])
      if (Math.hypot(p.x - a.x - t * (b.x - a.x), p.y - a.y - t * (b.y - a.y)) > 2)
        return false
    }
    return true
  }
  function within(start: number, end: number, edge = false) {
    const seconds = times[end] - times[start]
    return seconds <= (edge ? 0.2 : 2) ||
      (seconds <= (edge ? 0.5 : 3) && continuous(start, end))
  }
  const groups: Sample[][] = []
  let anchors: Sample[] = []
  function finish() {
    if (anchors.length >= 5) {
      const first = anchors[0].frame,
        last = anchors.at(-1)!.frame
      if (
        times[last] - times[first] >= 0.5 &&
        anchors.length >= (last - first + 1) * 0.1
      ) {
        let left = first - path[0].frame,
          right = last - path[0].frame
        // Only extend at the very edge of a continuous sequence.
        if (within(path[0].frame, first, true)) left = 0
        if (within(last, path.at(-1)!.frame, true))
          right = path.length - 1
        groups.push(path.slice(left, right + 1))
      }
    }
    anchors = []
  }
  for (const c of path) {
    if (!hits.has(c.frame)) continue
    if (anchors.length && !within(anchors.at(-1)!.frame, c.frame))
      finish()
    anchors.push(c)
  }
  finish()
  return groups
}
