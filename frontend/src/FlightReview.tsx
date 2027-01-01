import type { reviewGroups } from "./returnReview"
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react"
import type {
  AnalysisResult,
  TrackResult,
  DetectionPoint,
} from "./services/analysis"
import PathReview, { frameAt } from "./Review"
import ManualReview, { type ReviewProps } from "./ManualReview"
import { report } from "./report"
import "./flight-review.css"

function fileLink(url: string) {
  if (url.startsWith("blob:")) return url
  const file = new URL(url, location.href)
  file.searchParams.set("download", "true")
  return file.href
}

export function ExportMenu({ result }: { result: AnalysisResult }) {
  const menu = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const close = (event: Event) => {
      if (menu.current && !menu.current.contains(event.target as Node))
        menu.current.open = false
    }
    document.addEventListener("pointerdown", close)
    document.addEventListener("focusin", close)
    return () => {
      document.removeEventListener("pointerdown", close)
      document.removeEventListener("focusin", close)
    }
  }, [])
  const {
    annotatedVideoUrl: video,
    auditCsvUrl: audit,
    movementCsvUrl: csv,
  } = result
  return (
    <details
      className="export-menu"
      ref={menu}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.currentTarget.open = false
          e.currentTarget.querySelector("summary")?.focus()
        }
      }}
    >
      <summary className="ink-pill header-cta">
        <svg
          viewBox="0 0 24 24"
          width="17"
          height="17"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5" />
        </svg>
        Export
      </summary>
      <div
        onClick={() => {
          if (menu.current) menu.current.open = false
        }}
      >
        <button onClick={() => report(result)}>Download PDF</button>
        {video && (
          <a
            href={fileLink(video)}
            download={video.startsWith("blob:") ? "hawkeye.webm" : true}
          >
            Download annotated video
          </a>
        )}
        {csv && (
          <a href={fileLink(csv)} download="hawkeye-movement.csv">
            Download movement CSV
          </a>
        )}
        {audit && (
          <a href={fileLink(audit)} download="hawkeye-frame-audit.csv">
            Download frame audit CSV
          </a>
        )}
      </div>
    </details>
  )
}

const percent = (n: number) => (n * 100).toFixed(1) + "%"
const clock = (n: number) =>
  Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0")
type Seek = (frame: number) => void
function ConfidencePlot({
  points,
  count,
  frame,
  seek,
}: {
  points: DetectionPoint[]
  count: number
  frame: number
  seek?: Seek
}) {
  const gradient = useId()
  const [hover, setHover] = useState<number>()
  const last = Math.max(count - 1, points.at(-1)?.frame ?? 0)
  const data = useMemo(() => {
    const byFrame = new Map(points.map((p) => [p.frame, p]))
    const segments: string[][] = []
    let previous = -2
    let previousRaw:unknown
    for (const [i, p] of byFrame) {
      const raw = "rawId" in p ? p.rawId : undefined
      if (i !== previous + 1 || raw !== previousRaw) segments.push([])
      previousRaw = raw
      segments
        .at(-1)!
        .push(
          (last ? (i / last) * 1000 : 500).toFixed(2) +
            "," +
            (100 - p.confidence * 100).toFixed(2),
        )
      previous = i
    }
    // Preserve gaps, including isolated measurements, without a DOM node per frame.
    const lines = segments
      .map((s) => "M" + s.join("L") + (s.length === 1 ? "h0.01" : ""))
      .join("")
    const fill = segments
      .filter((s) => s.length > 1)
      .map((s) => "M" + s.join("L") + "V100H" + s[0].split(",")[0] + "Z")
      .join("")
    return { byFrame, lines, fill }
  }, [points, last])
  const index = hover ?? frame
  const sample = data.byFrame.get(index)
  const x = last ? (100 * index) / last : 50
  function pick(e: React.PointerEvent | React.MouseEvent) {
    const rect = e.currentTarget.getBoundingClientRect()
    return Math.round(
      last * Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
    )
  }
  const description =
    "Frame " +
    index +
    " · " +
    (sample
      ? percent(sample.confidence) +
        " · " +
        Math.round(sample.x) +
        " × " +
        Math.round(sample.y) +
        " px"
      : "No detection")
  return (
    <div className="confidence-chart">
      <div className="axis">
        {[100, 75, 50, 25, 0].map((n) => (
          <span key={n}>{n}%</span>
        ))}
      </div>
      <div
        className="confidence-plot"
        title={seek ? "Select a frame to seek" : "Inspect frame measurements"}
        role="slider"
        tabIndex={0}
        aria-label="Inspect confidence by frame"
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={index}
        aria-valuetext={description}
        onPointerMove={(e) => setHover(pick(e))}
        onPointerLeave={() => setHover(undefined)}
        onClick={(e) => {
          const i = pick(e)
          setHover(i)
          seek?.(i)
        }}
        onFocus={() => setHover(frame)}
        onBlur={() => setHover(undefined)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            seek?.(index)
            return
          }
          const next = ({
            ArrowLeft: index - 1,
            ArrowRight: index + 1,
            Home: 0,
            End: last,
          } as Record<string, number>)[e.key]
          if (next !== undefined) {
            e.preventDefault()
            setHover(Math.max(0, Math.min(last, next)))
          }
        }}
      >
        <svg
          viewBox="0 0 1000 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gradient} x2="0" y2="1">
              <stop stopColor="currentColor" stopOpacity=".24" />
              <stop offset="1" stopColor="currentColor" stopOpacity=".01" />
            </linearGradient>
          </defs>
          {[0, 25, 50, 75, 100].map((y) => (
            <path
              key={y}
              d={"M0 " + y + "h1000"}
              fill="none"
              stroke="var(--muted)"
              opacity=".4"
              strokeDasharray="2 3"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <path d={data.fill} fill={"url(#" + gradient + ")"} />
          <path
            d={data.lines}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {sample && (
          <i
            style={{ left: x + "%", top: 100 * (1 - sample.confidence) + "%" }}
          />
        )}
        {hover !== undefined && (
          <>
            <b style={{ left: x + "%" }} />
            <output
              style={{
                left: Math.max(0, Math.min(100, x)) + "%",
                transform: "translateX(-" + x + "%)",
              }}
            >
              {description}
            </output>
          </>
        )}
      </div>
    </div>
  )
}

type Hit = { track: TrackResult; point: DetectionPoint }
type Rect = Pick<DetectionPoint, "x" | "y" | "width" | "height">
function box(p: Rect, w: number, h: number): CSSProperties {
  return {
    left: (100 * (p.x - p.width! / 2)) / w + "%",
    top: (100 * (p.y - p.height! / 2)) / h + "%",
    width: (100 * p.width!) / w + "%",
    height: (100 * p.height!) / h + "%",
  }
}
function hasBox(p: Rect) {
  return (p.width ?? 0) > 0 && (p.height ?? 0) > 0
}
function labelPosition(p: Rect, w: number) {
  return {
    top: p.y - p.height! / 2 < 0.08 * w ? "0" : "auto",
    bottom: p.y - p.height! / 2 < 0.08 * w ? "auto" : "calc(100% + 4px)",
    ...((p.x - p.width! / 2) / w > 0.84 ? { right: 0 } : { left: 0 }),
  }
}
function Scrubber({
  result,
  frame,
  seek,
  overlays,
  toggle,
}: {
  result: AnalysisResult
  frame: number
  seek: Seek
  overlays: boolean
  toggle?: () => void
}) {
  const last = result.frameCount - 1
  const end = result.frameTimes?.[last] ?? last / result.fps!
  const step =
    [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600].find(
      (t) => end / t <= 12,
    ) ?? Math.ceil(end / 12)
  const ticks = Array.from(
    { length: Math.floor(end / step) + 1 },
    (_, i) => i * step,
  )
  // Place time labels by frame index, including for variable-rate recordings.
  const markers = useMemo(() => {
    const runs: { start: number; end: number; kind: string }[] = []
    const measured = new Set<number>()
    for (const t of result.tracks)
      for (const p of t.detections) measured.add(p.frame)
    const estimated = new Set(result.motionEstimates?.map((p) => p.frame))
    for (let i = 0; i <= last; i++) {
      const kind = measured.has(i)
        ? "measured"
        : estimated.has(i)
          ? "motion"
          : "gap"
      const prev = runs.at(-1)
      if (prev?.kind === kind) prev.end = i
      else runs.push({ start: i, end: i, kind })
    }
    return runs.map(({ start, end, kind }) => (
      <rect
        key={start}
        x={start}
        width={end - start + 1}
        height={1}
        fill={
          kind === "motion"
            ? "#db912a"
            : kind === "gap"
              ? "var(--border)"
              : "var(--text)"
        }
      />
    ))
  }, [result, last])
  return (
    <>
      <div className="review-ruler">
        <svg
          viewBox={`0 0 ${last + 1} 1`}
          preserveAspectRatio="none"
          aria-label="Detections in high contrast, gaps in grey and motion estimates in amber"
        >
          {markers}
        </svg>
        {ticks.map((t, i) => (
          <span
            key={t}
            style={{
              left: (100 * frameAt(result, t)) / Math.max(1, last) + "%",
            }}
            className={i % 2 ? "minor" : ""}
          >
            {end >= 60 ? clock(t) : t + "s"}
          </span>
        ))}
        <input
          type="range"
          aria-label="Seek to frame"
          min={0}
          max={last}
          value={frame}
          onChange={(e) => seek(+e.target.value)}
        />
      </div>
      <div className="review-step">
        <button
          aria-label="Previous frame"
          disabled={!frame}
          onClick={() => seek(frame - 1)}
        >
          ‹
        </button>
        <span>
          Frame {frame} / {last}
        </span>
        <button
          aria-label="Next frame"
          disabled={frame >= last}
          onClick={() => seek(frame + 1)}
        >
          ›
        </button>
        {toggle && (
          <button role="switch" aria-checked={overlays} onClick={toggle}>
            Show overlays
            <i />
          </button>
        )}
      </div>
    </>
  )
}

export default function FlightReview({
  result,
  source,
  marks,
  saveMarks,
  back,
  configuration,
  paths,
}: ReviewProps & {
  result: AnalysisResult
  source?: string
  back: () => void
  configuration?: React.ReactNode
  paths?: {
    groups: ReturnType<typeof reviewGroups>
    selected: string
    select: (id: string) => void
  }
}) {
  const { tracks, frameCount, frameTimes, fps, annotatedVideoUrl } = result
  const timed =
    frameCount > 0 && (frameTimes?.length === frameCount || !!(fps && fps > 0))
  const { hits, motion, canOverlay } = useMemo(() => {
    const hits = new Map<number, Hit[]>()
    let canOverlay = false
    for (const track of tracks)
      for (const point of track.detections) {
        const row = hits.get(point.frame) ?? []
        row.push({ point, track })
        hits.set(point.frame, row)
        if (hasBox(point)) canOverlay = true
      }
    return {
      hits,
      motion: new Map(result.motionEstimates?.map((m) => [m.frame, m])),
      canOverlay,
    }
  }, [result, tracks])
  // Prefer drawing interactive boxes on original pixels. Encoded annotations are a fallback.
  const [annotated, setAnnotated] = useState(
    !!annotatedVideoUrl && (!source || !timed || !canOverlay),
  )
  const src = annotated ? annotatedVideoUrl : source
  const [failed, setFailed] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const player = useRef<HTMLDivElement>(null)
  const resume = useRef(0)
  const [frame, setFrame] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [rate, setRate] = useState(1)
  const [duration, setDuration] = useState(0)
  const [seconds, setSeconds] = useState(0)
  const [[w, h], setSize] = useState([0, 0])
  const [overlays, setOverlays] = useState(true)
  const [selection, setSelection] = useState("")
  const choice = paths?.selected ?? selection
  const select = paths?.select ?? setSelection
  const [confidence, showConfidence] = useState(false)
  const [replaying, replay] = useState(false)
  const display = (t: TrackResult) => String(result.reidLinks?.[t.id] ?? t.id)
  const label = (t: TrackResult) =>
    "ID " +
    display(t) +
    (result.reidLinks?.[t.id]
      ? " (estimated, raw " + (t.rawId ?? t.id) + ")"
      : "")
  const row = hits.get(frame) ?? []
  const estimate = motion.get(frame)
  const track = tracks.find((t) => t.id === choice) ?? tracks[0]
  const points = track?.detections
  const stats = useMemo(
    () =>
      points?.length
        ? {
            count: new Set(points.map((p) => p.frame)).size,
            mean:
              points.reduce((sum, p) => sum + p.confidence, 0) / points.length,
            last: points[points.length - 1],
          }
        : null,
    [points],
  )
  const event = result.events.find((e) =>
    e.segmentId
      ? e.segmentId === track?.id
      : e.trackId === "Track " + track?.id,
  )
  const assessment =
    paths ? undefined : track === tracks[0] && result.assessment
      ? result.assessment
      : event
        ? {
            status: event.status,
            detectedFrames: event.frames,
            thresholdFrames: result.analysisOptions.persistenceFrames,
            explanation: undefined,
          }
        : undefined
  function update(time: number) {
    resume.current = time
    setSeconds(time)
    if (timed) setFrame(frameAt(result, time))
  }
  useEffect(() => {
    const v = video.current
    if (!v?.requestVideoFrameCallback) return
    let token: number
    const tick: VideoFrameRequestCallback = (_, meta) => {
      // A queued presentation callback can arrive after a paused seek.
      // Let seeked own the requested frame until playback resumes.
      if (!v.paused && !v.seeking) update(meta.mediaTime)
      token = v.requestVideoFrameCallback(tick)
    }
    token = v.requestVideoFrameCallback(tick)
    return () => v.cancelVideoFrameCallback(token)
  }, [result, src, failed])
  function seek(i: number) {
    const v = video.current
    if(paths && (!v || !timed)) {
      replay(false)
      setFrame(i)
      return
    }
    if (!v || !timed || v.readyState < 1) return
    v.pause()
    const time = frameTimes?.[i] ?? i / fps!
    const step =
      frameTimes?.[i + 1] !== undefined
        ? frameTimes[i + 1] - time
        : 1 / (fps || 30)
    v.currentTime = time + Math.min(0.002, Math.max(0, step / 2))
  }
  function play() {
    const v = video.current
    if (!v) return
    if (!v.paused) v.pause()
    else void v.play().catch((error) => {
        if (error.name !== "AbortError") setFailed(true)
      })
  }
  async function fullscreen() {
    if (document.fullscreenElement) await document.exitFullscreen()
    else if (document.fullscreenEnabled && player.current)
      await player.current.requestFullscreen()
    else
      (video.current as HTMLVideoElement & {
        webkitEnterFullscreen?: () => void
      } | null)?.webkitEnterFullscreen?.()
  }
  const visible = row.map((hit) => label(hit.track))
  if (estimate) visible.push("ID " + estimate.id + " · motion estimate")
  const live = timed && !annotated && canOverlay
  const media = !!src && !failed
  const standalone = !!paths && (!media || !timed)
  useEffect(() => {
    if (!standalone || !replaying) return
    const token = setInterval(() => setFrame(f => (f + 1) % Math.max(1,frameCount)),50)
    return () => clearInterval(token)
  }, [standalone, replaying, frameCount])
  const pathPlot = paths && <PathReview result={result} groups={paths.groups} selected={choice} onSelect={select} frame={frame}/>
  const rawIds = paths?.groups.find(g => g.id===choice)?.parts.map(t => t.rawId ?? t.id)
  return (
    <section className="flight-room">
      <button
        className="review-back"
        onClick={() => {
          video.current?.pause()
          back()
        }}
      >
        ← &nbsp;All results
      </button>
      <div className="review-heading">
        <h1>
          Flight <em>{paths?"paths":"review"}</em>
        </h1>
        <span className="complete-tag">
          <i />
          Analysis complete
        </span>
      </div>
      <div className="review-grid">
        <div className="review-main">
          {!src && paths ? <p>Results only · the video was not saved with this analysis.</p> : !src ? (
            <div className="analysis-empty">
              <strong>Results only</strong>The video was not saved with this
              analysis.
            </div>
          ) : failed ? (
            <div className="analysis-empty">
              <p role="status">This browser could not play the video.</p>
              <button
                className="button secondary"
                onClick={() => setFailed(false)}
              >
                Retry playback
              </button>
            </div>
          ) : (
            <div
              className={"review-player" + (playing ? " is-playing" : "")}
              ref={player}
              style={{ "--ratio": w && h ? w / h : 16 / 9 } as CSSProperties}
              onKeyDown={(e) => {
                if (
                  e.target instanceof HTMLButtonElement ||
                  e.target instanceof HTMLInputElement ||
                  e.target instanceof HTMLSelectElement
                )
                  return
                if (e.key === " ") {
                  e.preventDefault()
                  play()
                }
                if (
                  timed &&
                  (e.key === "ArrowLeft" || e.key === "ArrowRight")
                ) {
                  e.preventDefault()
                  seek(
                    Math.min(
                      frameCount - 1,
                      Math.max(0, frame + (e.key === "ArrowRight" ? 1 : -1)),
                    ),
                  )
                }
              }}
            >
              <div className="frame-plane">
                <video
                  key={src}
                  className="source-video"
                  tabIndex={0}
                  ref={video}
                  src={src}
                  playsInline
                  preload="auto"
                  muted={muted}
                  aria-label={
                    annotated
                      ? "Annotated analysis video"
                      : "Selected source video"
                  }
                  onClick={play}
                  onLoadedMetadata={(e) => {
                    const v = e.currentTarget
                    setSize([v.videoWidth, v.videoHeight])
                    v.playbackRate = rate
                    if (resume.current > 0) v.currentTime = resume.current
                  }}
                  onDurationChange={(e) =>
                    setDuration(
                      Number.isFinite(e.currentTarget.duration)
                        ? e.currentTarget.duration
                        : 0,
                    )
                  }
                  onPlay={() => setPlaying(true)}
                  onPause={() => setPlaying(false)}
                  onEnded={() => setPlaying(false)}
                  onSeeked={(e) => update(e.currentTarget.currentTime)}
                  onTimeUpdate={(e) => {
                    if (
                      !(
                        "requestVideoFrameCallback" in
                        HTMLVideoElement.prototype
                      )
                    )
                      update(e.currentTarget.currentTime)
                  }}
                  onError={() => {
                    setPlaying(false)
                    setFailed(true)
                  }}
                />
                {live && overlays && w > 0 && h > 0 && (
                  <>
                    {row
                      .filter((hit) => hasBox(hit.point))
                      .map(({ track: t, point: p }) => (
                        <button
                          key={t.id}
                          className="drone-box"
                          aria-pressed={track === t}
                          aria-label={"Select " + label(t)}
                          onClick={() => select(t.id)}
                          style={box(p, w, h)}
                        >
                          <span style={labelPosition(p, w)}>
                            ID {display(t)}
                          </span>
                        </button>
                      ))}
                    {estimate && (
                      <div
                        className="drone-box estimate"
                        style={box(estimate, w, h)}
                      >
                        <span style={labelPosition(estimate, w)}>
                          ID {estimate.id} · Motion estimate
                        </span>
                      </div>
                    )}
                  </>
                )}
              </div>
              <div className="video-toolbar">
                <button onClick={play} aria-label={playing ? "Pause" : "Play"}>
                  <svg viewBox="0 0 24 24" fill="currentColor">
                    <path
                      d={
                        playing ? "M5 4h5v16H5zM14 4h5v16h-5z" : "M6 3v18l15-9z"
                      }
                    />
                  </svg>
                </button>
                <span>
                  {clock(seconds)} /{" "}
                  {duration ? clock(Math.round(duration)) : "–:––"}
                </span>
                <select
                  aria-label="Playback speed"
                  value={rate}
                  onChange={(e) => {
                    setRate(+e.target.value)
                    if (video.current)
                      video.current.playbackRate = +e.target.value
                  }}
                >
                  {[0.25, 0.5, 1, 1.5, 2].map((n) => (
                    <option key={n} value={n}>
                      {n}×
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => setMuted(!muted)}
                  aria-label={muted ? "Unmute" : "Mute"}
                >
                  <svg viewBox="0 0 24 24">
                    <path d="M3 9h4l5-4v14l-5-4H3Z" />
                    <path
                      d={
                        muted
                          ? "m16 9 6 6m0-6-6 6"
                          : "M15 8q4 4 0 8M18 5q7 7 0 14"
                      }
                    />
                  </svg>
                </button>
                <button aria-label="Toggle fullscreen" onClick={fullscreen}>
                  <svg viewBox="0 0 24 24">
                    <path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5" />
                  </svg>
                </button>
                {duration > 0 && (
                  <input
                    type="range"
                    aria-label="Video time"
                    min={0}
                    max={duration}
                    step="any"
                    value={Math.min(duration, seconds)}
                    onChange={(e) => {
                      if (video.current) {
                        video.current.currentTime = +e.target.value
                        setSeconds(+e.target.value)
                      }
                    }}
                  />
                )}
              </div>
            </div>
          )}
          {standalone && <>
            {media && <p>Frame timing is unavailable. Replay the path separately.</p>}
            {pathPlot}
            <div className="scrubber">
              <button className="button secondary" onClick={()=>replay(!replaying)}>{replaying?"Pause path":"Replay path"}</button>
              <input aria-label="Path frame" type="range" min={0} max={Math.max(0,frameCount-1)} value={frame} onChange={e=>seek(+e.target.value)}/>
            </div>
          </>}
          {media && timed && (
            <Scrubber
              result={result}
              frame={frame}
              seek={seek}
              overlays={overlays}
              toggle={live ? () => setOverlays(!overlays) : undefined}
            />
          )}
          <div className="review-meta">
            {src && (
              <span>{annotated ? "Annotated result" : "Source video"}</span>
            )}
            {timed && (
              <span>
                Frame {frame} · {visible.join(", ") || "No confirmed boxes"}
              </span>
            )}
            {source && annotatedVideoUrl && (
              <button
                onClick={() => {
                  setAnnotated(!annotated)
                  setFailed(false)
                  setPlaying(false)
                  setSize([0, 0])
                }}
              >
                {annotated ? "Show source video" : "Show annotated result"}
              </button>
            )}
          </div>
        </div>
        <aside className="inspector">
          {track ? (
            <>
              <div
                className="review-ids"
                role="group"
                aria-label="Select track"
              >
                {tracks.map((t) => (
                  <button
                    key={t.id}
                    aria-pressed={track === t}
                    onClick={() => select(t.id)}
                  >
                    {label(t)}
                  </button>
                ))}
              </div>
              <div className="inspect-title">
                <h2>Drone {display(track)}</h2>
                <span>
                  {result.reidLinks?.[track.id] ? "Segment" : "Full clip"}
                </span>
              </div>
              {result.reidLinks?.[track.id] && (
                <p>
                  Estimated link · raw {track.rawId ?? track.id}. Statistics
                  cover this segment only.
                </p>
              )}
              {stats && points ? (
                <>
                  <div className="score-label">Mean confidence</div>
                  <strong className="review-score">
                    {percent(stats.mean)}
                  </strong>
                  {paths && !standalone && <div className="plot-tabs" role="group" aria-label="Track visualization">
                    <button aria-pressed={!confidence} onClick={()=>showConfidence(false)}>Flight path</button>
                    <button aria-pressed={confidence} onClick={()=>showConfidence(true)}>Confidence</button>
                  </div>}
                  {paths && !standalone && !confidence ? pathPlot : <ConfidencePlot
                    key={track.id}
                    points={points}
                    count={frameCount}
                    frame={frame}
                    seek={standalone || (media && timed) ? seek : undefined}
                  />}
                  <div className="review-stats">
                    <div>
                      <strong>{stats.count}</strong>Detected frames
                    </div>
                    <div>
                      <strong>
                        {frameCount ? percent(stats.count / frameCount) : "—"}
                      </strong>
                      Frame coverage
                    </div>
                  </div>
                </>
              ) : (
                <p>Frame measurements are unavailable for this track.</p>
              )}
              {paths && rawIds && rawIds.length>1 && <p className="segment-note">Linked segments · raw IDs {rawIds.join(", ")}. Review the link below.</p>}
              <details className="review-details">
                <summary>Track details</summary>
                {stats && points && (
                  <div className="data-list">
                    <div>
                      <span>Last centre coordinate</span>
                      <strong>
                        {Math.round(stats.last.x)} × {Math.round(stats.last.y)}{" "}
                        px
                      </strong>
                    </div>
                    <div>
                      <span>Frame range</span>
                      <strong>
                        {points[0].frame}–{stats.last.frame}
                      </strong>
                    </div>
                    <div>
                      <span>Raw track IDs</span>
                      <strong>{rawIds?.join(", ") ?? track.rawId ?? track.id}</strong>
                    </div>
                  </div>
                )}
                {assessment && (
                  <>
                    <strong>{assessment.status}</strong>
                    <p>
                      {assessment.explanation ??
                        `The track was detected in ${assessment.detectedFrames} frames against a threshold of ${assessment.thresholdFrames}.`}
                    </p>
                    <p>
                      Persistence measures visibility. It cannot establish
                      payload, intent or danger.
                    </p>
                  </>
                )}
                {!!motion.size && (
                  <p>
                    Amber motion estimates are excluded from confidence and
                    coverage.
                  </p>
                )}
                {!!Object.keys(result.reidLinks ?? {}).length && (
                  <p>
                    Review estimated links in Tracking &amp; Trajectory.
                    Statistics use individual track segments.
                  </p>
                )}
              </details>
            </>
          ) : (
            <div className="compact-empty">
              <strong>No AI detections</strong>
              <p>
                No track passed the confidence and consistency checks. A drone
                may still be visible.
              </p>
            </div>
          )}
          {configuration && <details className="review-details">
            <summary>Analysis configuration</summary>
            {configuration}
          </details>}
        </aside>
      </div>
      {media && !annotated && (
        <ManualReview video={video} marks={marks} saveMarks={saveMarks} />
      )}
    </section>
  )
}
