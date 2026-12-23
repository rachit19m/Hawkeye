import { useRef, useState } from "react"
import "./parcel.css"

type Frame = { pixels: ImageData; time: number }
type Point = { x: number; y: number }

// Compare aligned frames. Reject diffuse changes and competing regions.
function compare(a: ImageData, b: ImageData) {
  const { width: w, height: h } = a,
    n = w * h
  const mask = new Uint8Array(n),
    queue = new Int32Array(n)
  let total = 0
  for (let i = 0; i < n; i++) {
    let delta = 0
    for (let c = i * 4; c < i * 4 + 3; c++)
      delta += Math.abs(a.data[c] - b.data[c])
    if (delta > 135) {
      mask[i] = 1
      total++
    }
  }
  if (total < n * 0.0005) return { status: "No clear change" }
  if (total > n * 0.4) return { status: "Inconclusive · widespread change" }
  let best = 0,
    box
  for (let i = 0; i < n; i++) {
    if (!mask[i]) continue
    queue[0] = i
    mask[i] = 0
    let left = w,
      right = 0,
      top = h,
      bottom = 0,
      count = 1
    for (let j = 0; j < count; j++) {
      const k = queue[j],
        x = k % w,
        y = Math.floor(k / w)
      left = Math.min(x, left)
      right = Math.max(x, right)
      top = Math.min(y, top)
      bottom = Math.max(y, bottom)
      for (const next of [
        x ? k - 1 : -1,
        x < w - 1 ? k + 1 : -1,
        k - w,
        k + w,
      ]) {
        if (mask[next]) {
          mask[next] = 0
          queue[count++] = next
        }
      }
    }
    if (count > best) {
      best = count
      box = { left, top, width: right - left + 1, height: bottom - top + 1 }
    }
  }
  if (
    !box ||
    best < total * 0.65 ||
    best < 100 ||
    !box.left ||
    !box.top ||
    box.left + box.width === w ||
    box.top + box.height === h
  )
    return { status: "Inconclusive · check alignment and framing" }
  return { status: "Possible added object", box }
}

export default function Parcel({
  src,
  choose, save,
}: {
  src?: string
  choose: () => void
  save?: (measurements:object)=>void
}) {
  const movie = useRef<HTMLVideoElement>(null),
    screen = useRef<HTMLCanvasElement>(null)
  const [base, setBase] = useState<Frame>(),
    [sample, setSample] = useState<Frame>()
  const [result, setResult] = useState<ReturnType<typeof compare>>()
  const [points, mark] = useState<Point[]>([]),
    [length, setLength] = useState(""),
    [mass, setMass] = useState("")
  const [error, warn] = useState(""),
    [ready, setReady] = useState(false)
  const box = result?.box
  const span =
    points.length === 2
      ? Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y)
      : 0
  const scale =
    span >= 20 && Number.isFinite(+length) && +length > 0 ? +length / span : 0
  function capture(reference: boolean) {
    const v = movie.current!,
      canvas = screen.current!
    v.pause()
    if (v.seeking || v.readyState < 2)
      return warn("Wait for the frame to load.")
    if (!reference && base && Math.abs(base.time - v.currentTime) < 0.01)
      return warn("Seek to a different frame first.")
    const ratio = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight))
    canvas.width = Math.round(v.videoWidth * ratio)
    canvas.height = Math.round(v.videoHeight * ratio)
    const ctx = canvas.getContext("2d")!
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height)
    const frame = {
      pixels: ctx.getImageData(0, 0, canvas.width, canvas.height),
      time: v.currentTime,
    }
    warn("")
    mark([])
    setSample(undefined)
    setResult(undefined)
    if (reference) {
      setBase(frame)
      setMass("")
      setLength("")
      return
    }
    if (
      !base ||
      base.pixels.width !== canvas.width ||
      base.pixels.height !== canvas.height
    )
      return warn("Resolution changed. Set a new reference.")
    const r = compare(base.pixels, frame.pixels)
    setSample(frame)
    setResult(r)
    if (r.box) {
      const { left, top, width, height } = r.box
      ctx.lineWidth = 3
      ctx.strokeStyle = "#42d3e7"
      ctx.strokeRect(left, top, width, height)
    }
  }
  return (
    <div className="content parcel">
      <section>
        <small>PAYLOAD ASSESSMENT / CONTROLLED TEST</small>
        <h2>Parcel comparison</h2>
        <p>
          Use a fixed camera and a stationary drone. Record the unloaded drone
          first, then attach the parcel without moving the drone. Keep lighting
          and background unchanged.
        </p>
        <button onClick={choose}>
          {src ? "Change video" : "Choose video in Video Analysis"}
        </button>
      </section>
      {src && (
        <div className="parcel-grid">
          <section>
            <small>01 / SOURCE VIDEO</small>
            <video
              ref={movie}
              src={src}
              controls
              playsInline
              aria-label="Parcel source"
              onLoadedData={() => setReady(true)}
              onError={() => {
                setReady(false)
                warn("Cannot play this file. Try an H.264 MP4.")
              }}
            />
            <p>
              Seek to each frame before saving it. Comparison runs locally in
              your browser.
            </p>
            <button disabled={!ready} onClick={() => capture(true)}>
              Set unloaded frame
            </button>
            <button disabled={!ready || !base} onClick={() => capture(false)}>
              Compare current frame
            </button>
            {error && <p role="alert">{error}</p>}
            {base && (
              <p>
                Unloaded · {base.time.toFixed(2)} s{" "}
                {sample && " / Test · " + sample.time.toFixed(2) + " s"}
              </p>
            )}
          </section>
          <section>
            <small>02 / FRAME DIFFERENCE</small>
            <h2 role="status">
              {result?.status ??
                (base ? "Reference saved" : "Waiting for reference")}
            </h2>
            <div style={{ position: "relative" }} hidden={!base}>
              <canvas
                ref={screen}
                aria-label="Captured frame"
                onClick={(e) => {
                  if (!box) return
                  const c = e.currentTarget,
                    r = c.getBoundingClientRect()
                  mark(previous => [
                    ...(previous.length === 2 ? [] : previous),
                    {
                      x: ((e.clientX - r.left) * c.width) / r.width,
                      y: ((e.clientY - r.top) * c.height) / r.height,
                    },
                  ])
                }}
              />
              {box && sample && (
                <svg
                  viewBox={`0 0 ${sample.pixels.width} ${sample.pixels.height}`}
                >
                  <polyline
                    points={points.map((p) => p.x + "," + p.y).join(" ")}
                    stroke="orange"
                    strokeWidth="3"
                  />
                  {points.map((p, i) => (
                    <circle key={i} cx={p.x} cy={p.y} r="5" fill="orange" />
                  ))}
                </svg>
              )}
            </div>
            <p>
              Only visible changes are measured. Motion and shadows can mimic a
              parcel. A box cannot confirm attachment, and no change does not
              rule out a parcel.
            </p>
            {box && (
              <>
                <small>03 / PROJECTED WIDTH × HEIGHT</small>
                <h2>
                  {box.width} × {box.height} px
                </h2>
                <p>
                  Pixels refer to the displayed analysis frame (
                  {sample?.pixels.width} × {sample?.pixels.height}). Check the
                  cyan outline. Tap both ends of a known length in the same
                  plane as the parcel, facing the camera. Tap again to restart.
                </p>
                <label>
                  Reference length (cm)
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={length}
                    onChange={(e) => setLength(e.target.value)}
                  />
                </label>
                <p aria-live="polite">
                  {scale
                    ? `Estimated face · ${(box.width * scale).toFixed(1)} × ${(box.height * scale).toFixed(1)} cm`
                    : span < 20
                      ? "Mark two points at least 20 pixels apart."
                      : "Enter a positive length."}
                </p>
                <label>
                  Scale reading (kg, optional)
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={mass}
                    onChange={(e) => setMass(e.target.value)}
                  />
                </label>
                <p>
                  Depth and weight cannot be inferred from this view. Enter a
                  measured weight only.
                </p>
                <button
                  disabled={!!mass && !(+mass > 0)}
                  onClick={() => {
                    const measurements=                            {
                              method: "aligned frame difference",
                              referenceSeconds: base?.time,
                              testSeconds: sample?.time,
                              status: result?.status,
                              framePixels: [
                                sample?.pixels.width,
                                sample?.pixels.height,
                              ],
                              boxPixels: box,
                              referencePoints: points,
                              referenceCm: scale ? +length : null,
                              estimatedFaceCm: scale
                                ? [box.width * scale, box.height * scale]
                                : null,
                              manualKg: mass ? +mass : null,
                            };
                    save?.(measurements);
                    const link = document.createElement("a")
                    link.download = "parcel-comparison.json"
                    link.href = URL.createObjectURL(
                      new Blob(
                        [
                          JSON.stringify(
                            measurements,
                            null,
                            2,
                          ),
                        ],
                        { type: "application/json" },
                      ),
                    )
                    link.click()
                    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
                  }}
                >
                  {save?"Save and export measurements":"Export measurements"}
                </button>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
