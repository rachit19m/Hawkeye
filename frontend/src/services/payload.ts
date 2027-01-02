import type { AnalysisResult, DetectionPoint } from "./analysis"

export type Box = { x: number, y: number, width: number, height: number }
type Direct = DetectionPoint & {
  width: number
  height: number
  segment: string
  track: string
}
type Candidate = Direct & { crowded: boolean }
export type Evidence = {
  source?: "measured"
  track: string
  segment: string
  frame: number
  seconds: number
  crop: Box
  drone: Box
  flags: string[]
  image: string
}
export const labels = {
  suspected: "Suspected external payload",
  clear: "No visible payload",
  insufficient: "Insufficient visual evidence",
}
export type Decision = keyof typeof labels
export type Review = Omit<Evidence, "image"> & {
  decision: Decision
  attachment?: Box
}

// Compare relative positions as the drone changes apparent size. The tolerance
// is a conservative manual-review check, not a detector score or calibration.
function compatible(a: Review, b: Review) {
  if (a.decision !== "suspected") return true
  const position = ({ attachment: box, drone }: Review) => [
    (box!.x + box!.width / 2 - drone.x) / drone.width,
    (box!.y + box!.height / 2 - drone.y) / drone.height,
  ]
  const [x, y] = position(a), [u, v] = position(b)
  return Math.hypot(x - u, y - v) <= 0.35
}

export function summarize(notes: Review[]) {
  const votes = notes.filter(n =>
    !n.flags.length && Number.isFinite(n.seconds) && n.seconds >= 0 &&
    Number.isInteger(n.frame) && n.frame >= 0 &&
    (n.decision === "clear" ? !n.attachment :
      n.decision === "suspected" && n.attachment &&
      n.attachment.width >= 3 && n.attachment.height >= 3 &&
      n.attachment.x >= n.crop.x && n.attachment.y >= n.crop.y &&
      n.attachment.x + n.attachment.width <= n.crop.x + n.crop.width &&
      n.attachment.y + n.attachment.height <= n.crop.y + n.crop.height))
    .sort((a,b) => a.seconds - b.seconds)
  const conflict = new Set(votes.map(n => n.decision)).size > 1
  const support: Review[] = []
  let mismatch = false
  if (!conflict && new Set(votes.map(n => n.track)).size === 1) {
    for (const segment of new Set(votes.map(n => n.segment))) {
      const group = votes.filter(n => n.segment === segment)
      const spaced: Review[] = []
      for (const item of group) {
        const prior = spaced.at(-1)
        if (prior && (item.frame <= prior.frame || item.seconds - prior.seconds < 0.25)) continue
        if (spaced.some(n => !compatible(n, item))) mismatch = true
        spaced.push(item)
      }
      if (spaced.length >= 2) support.push(...spaced)
    }
  }
  const supportingFrameIds = mismatch ? [] : support.map(n => n.frame)
  return {
    decision: supportingFrameIds.length ? votes[0].decision : "insufficient" as Decision,
    supportingFrames: supportingFrameIds.length,
    supportingFrameIds,
    conflict: conflict || mismatch,
    mismatch,
  }
}

// Only measured boxes enter this index. Interpolations live in motionEstimates.
export function indexDetections(result?: AnalysisResult) {
  const frames = new Map<number, Direct[]>()
  const tracks = new Map<string, Candidate[]>()
  for (const { id, detections } of result?.tracks ?? []) {
    for (const d of detections) {
      if (
        !Number.isInteger(d.frame) ||
        d.frame < 0 ||
        (result?.frameCount && d.frame >= result.frameCount) ||
        d.confidence > 1 ||
        d.confidence <= 0 ||
        !d.width ||
        !d.height ||
        d.width <= 0 ||
        d.height <= 0 ||
        ![d.x, d.y, d.width, d.height, d.confidence].every(Number.isFinite)
      )
        continue
      const list = frames.get(d.frame) ?? []
      list.push({
        ...d,
        width: d.width,
        height: d.height,
        segment: id,
        track: String(result?.reidLinks?.[id] ?? id),
      })
      frames.set(d.frame, list)
    }
  }
  for (const list of frames.values()) {
    for (const d of list) {
      const crowded = list.some(
        (o) =>
          o !== d &&
          (o.track === d.track ||
            (Math.abs(o.x - d.x) < (d.width + o.width) / 2 &&
              o.y + o.height / 2 > d.y - d.height / 2 &&
              o.y - o.height / 2 < d.y + d.height * 1.5)),
      )
      const points = tracks.get(d.track) ?? []
      points.push({ ...d, crowded })
      tracks.set(d.track, points)
    }
  }
  return tracks
}

export function samplePoints(points: Candidate[]) {
  const sorted = [...points].sort((a, b) => a.frame - b.frame)
  const buckets = new Map<number, Candidate>()
  const rank = (d: Candidate) =>
    (d.crowded ? 0 : 1) * d.width * d.height * (1 + d.confidence)
  sorted.forEach((d, i) => {
    const k = Math.floor((i * 24) / sorted.length)
    const prior = buckets.get(k)
    if (!prior || rank(d) > rank(prior)) buckets.set(k, d)
  })
  return new Map([...buckets.values()].map((d) => [d.frame, d]))
}

export function quality(
  d: Box,
  width: number,
  height: number,
  crowded: boolean,
  pixels: ImageData,
) {
  const flags: string[] = []
  if (d.width < 64 || d.height < 32) flags.push("Too small")
  if (
    d.x <= 0 ||
    d.y <= 0 ||
    d.x + d.width >= width ||
    d.y + d.height * 2 >= height
  )
    flags.push("Limited view around drone")
  if (crowded) flags.push("Overlapping tracks")
  const { data, width: w, height: h } = pixels
  const luma = (i: number) =>
    (data[i * 4] * 3 + data[i * 4 + 1] * 6 + data[i * 4 + 2]) / 10
  let sum = 0,
    squares = 0,
    edges = 0
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x,
        value = luma(i)
      sum += value
      squares += value * value
      edges +=
        (4 * value - luma(i - 1) - luma(i + 1) - luma(i - w) - luma(i + w)) ** 2
    }
  const count = Math.max(1, (w - 2) * (h - 2))
  const sharpness = edges / count
  if (squares / count - (sum / count) ** 2 < 100) flags.push("Low contrast")
  if (sharpness < 25) flags.push("Low detail")
  return { flags, sharpness }
}

export async function extract(
  file: File,
  points: Candidate[],
  signal: AbortSignal,
) {
  const { Input, ALL_FORMATS, BlobSource, VideoSampleSink } = await import(
    "mediabunny"
  )
  const input = new Input({
    formats: ALL_FORMATS,
    source: new BlobSource(file),
  })
  const wanted = samplePoints(points)
  const ranked: { evidence: Evidence, score: number }[] = []
  try {
    const stream = await input.getPrimaryVideoTrack()
    if (!stream || !(await stream.canDecode()))
      throw Error("Unsupported recording")
    const w = stream.displayWidth,
      h = stream.displayHeight
    const canvas = document.createElement("canvas")
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!
    let frame = -1,
      start = 0
    // Walk presentation order once. A seek to frame/fps can miss variable-rate frames.
    for await (const sample of new VideoSampleSink(stream).samples()) {
      try {
        signal.throwIfAborted()
        frame++
        if (frame === 0) start = sample.timestamp
        const d = wanted.get(frame)
        if (!d) continue
        wanted.delete(frame)
        if (d.x < 0 || d.x >= w || d.y < 0 || d.y >= h || d.width > w || d.height > h) continue
        const drone = {
          x: d.x - d.width / 2,
          y: d.y - d.height / 2,
          width: d.width,
          height: d.height,
        }
        const pad = Math.max(48, d.width * 0.9, d.height * 1.2)
        const x = Math.max(0, Math.floor(d.x - pad)),
          y = Math.max(0, Math.floor(d.y - pad * 0.7))
        const crop = {
          x,
          y,
          width: Math.min(w, Math.ceil(d.x + pad)) - x,
          height: Math.min(h, Math.ceil(d.y + pad * 1.4)) - y,
        }
        const scale = Math.min(1, 640 / Math.max(crop.width, crop.height))
        canvas.width = Math.ceil(crop.width * scale)
        canvas.height = Math.ceil(crop.height * scale)
        const sx = canvas.width / crop.width,
          sy = canvas.height / crop.height
        sample.draw(ctx, -x * sx, -y * sy, w * sx, h * sy)
        const pixels = ctx.getImageData(
          (drone.x - x) * sx,
          (drone.y - y) * sy,
          Math.max(1, d.width * sx),
          Math.max(1, d.height * sy),
        )
        const { flags, sharpness } = quality(drone, w, h, d.crowded, pixels)
        ranked.push({
          evidence: {
            source: "measured",
            frame,
            seconds: sample.timestamp - start,
            segment: d.segment,
            track: d.track,
            crop,
            drone,
            flags,
            image: canvas.toDataURL("image/png"),
          },
          score: Math.log1p(sharpness) * Math.sqrt(d.width * d.height),
        })
        if (!wanted.size) break
      } finally {
        sample.close()
      }
    }
  } finally {
    input.dispose()
  }
  ranked.sort(
    (a, b) =>
      a.evidence.flags.length - b.evidence.flags.length || b.score - a.score,
  )
  const selected: Evidence[] = []
  for (const { evidence } of ranked) {
    if (selected.every((e) => Math.abs(e.seconds - evidence.seconds) >= 0.25))
      selected.push(evidence)
    if (selected.length === 5) break
  }
  return selected
}
