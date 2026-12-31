import type { Box } from "./association"
import type { VideoSampleSink } from "mediabunny"

// Work in the 640-square detector canvas. Compare a dark center with
// the surrounding green channel to reject textured patches and long edges.
export function silhouettes(image: Uint8ClampedArray, dx: number, dy: number) {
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
          if (values[i + 640 * v + u] + 24 >= low) continue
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
        n < 8 ||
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

// Two views per frame, eight frames per inference. Map each detection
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
) {
  const hits = new Map<number, Box>()
  const candidates = paths.flat()
  if (!candidates.length) return hits
  const zoom = [1.4, 2]
  let batch: Sample[] = []
  async function flush() {
    const { raw, count } = await predict(ctx.getImageData(0, 0, 640, 640).data)
    for (let i = 0; i < count; i++) {
      const confidence = raw[4 * count + i]
      if (confidence < threshold) continue
      const u = raw[i],
        v = raw[count + i],
        col = Math.floor(u / 160),
        row = Math.floor(v / 160)
      const tile = col + 4 * row,
        c = batch[Math.floor(tile / 2)]
      if (!c || col < 0 || col > 3 || row < 0 || row > 3) continue
      const z = zoom[tile % 2],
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
        const tile = 2 * batch.length + k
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
    if (batch.length === 8) await flush()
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
) {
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
        if (times[first] - times[path[0].frame] <= 0.2) left = 0
        if (times[path.at(-1)!.frame] - times[last] <= 0.2)
          right = path.length - 1
        groups.push(path.slice(left, right + 1))
      }
    }
    anchors = []
  }
  for (const c of path) {
    if (!hits.has(c.frame)) continue
    if (anchors.length && times[c.frame] - times[anchors.at(-1)!.frame] > 2)
      finish()
    anchors.push(c)
  }
  finish()
  return groups
}
