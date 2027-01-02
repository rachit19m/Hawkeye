import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react"
import type { AnalysisResult } from "./services/analysis"
import {
  extract,
  indexDetections,
  labels,
  summarize,
  type Box,
  type Decision,
  type Evidence,
  type Review,
} from "./services/payload"
import "./payload.css"

type Props = {
  file?: File
  result?: AnalysisResult
  saved?: Review[]
  save?: (notes: Review[]) => Promise<void>
}
function stamp(t: number) {
  const ms = Math.round(t * 1000)
  return (
    String(Math.floor(ms / 60000)).padStart(2, "0") +
    ":" +
    ((ms % 60000) / 1000).toFixed(3).padStart(6, "0")
  )
}
function saveExport(value: object, track: string) {
  const a = document.createElement("a")
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(value)], { type: "application/json" }),
  )
  a.download = "hawkeye-payload-" + track + ".json"
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}

export default function PayloadEvidence(props: Props) {
  const tracks = useMemo(() => indexDetections(props.result), [props.result])
  const ids = [...tracks.keys()].sort((a, b) => Number(a) - Number(b))
  const [choice, choose] = useState("")
  const id = choice || ids[0]
  return (
    <div className="content">
      <section className="card payload">
        <header>
          <div>
            <small>ORIGINAL FRAMES</small>
            <h2>External payload review</h2>
          </div>
          {id && (
            <label>
              Track{" "}
              <select
                value={id}
                aria-label="Payload track"
                onChange={(e) => choose(e.target.value)}
              >
                {ids.map((key) => (
                  <option key={key} value={key}>
                    ID {key}
                  </option>
                ))}
              </select>
            </label>
          )}
        </header>
        {id ? (
          <Track key={id} {...props} id={id} points={tracks.get(id)!} />
        ) : (
          <p>
            {props.result
              ? "No measured drone boxes in this analysis. Insufficient visual evidence."
              : "Analyze a recording in Video Analysis to inspect individual drone tracks."}
          </p>
        )}
      </section>
    </div>
  )
}

function Track({
  file,
  result,
  saved = [],
  save,
  id,
  points,
}: Props & {
  id: string
  points: Parameters<typeof extract>[1]
}) {
  const [frames, setFrames] = useState<Evidence[]>([])
  const [zoom, setZoom] = useState(1)
  const viewport = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = viewport.current
    if (!el) return
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2
  }, [zoom])
  const [index, select] = useState(0)
  const [message, setMessage] = useState(
    file
      ? "Finding the clearest frames…"
      : "Results only. The original video was not saved.",
  )
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState("")
  const current = frames[index]
  const notes = saved.filter((n) => n.track === id)
  const note = notes.find((n) => n.frame === current?.frame)
  const summary = summarize(notes)

  useEffect(() => {
    if (!file) return
    const controller = new AbortController()
    extract(file, points, controller.signal)
      .then((rows) => {
        if (controller.signal.aborted) return
        setFrames(rows)
        setMessage(
          rows.length
            ? ""
            : "No matching source frames. Insufficient visual evidence.",
        )
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setMessage(
            "Cannot decode the original here. Try a WebCodecs browser and a supported recording.",
          )
      })
    return () => controller.abort()
  }, [file, points])

  async function record(decision?: Decision, attachment?: Box) {
    if (!save || busy) return
    const next = saved.filter((n) => n !== note)
    const { image: _, ...metadata } = current
    if (decision) next.push({ ...metadata, decision, attachment })
    setBusy(true)
    try {
      await save(next)
      setStatus(decision ? "Review saved" : "Review removed")
    } catch {
      setStatus("Could not save review. Try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="payload-grid">
      <div>
        {message ? (
          <div className="pe-placeholder" role="status">
            {message}
          </div>
        ) : (
          current && (
            <>
              <div className="pe-tools" role="group" aria-label="Evidence zoom">
                <span>Original crop</span>
                {[1, 2, 3].map(level => <button key={level} aria-pressed={zoom === level}
                  onClick={() => setZoom(level)}>{level}×</button>)}
              </div>
              <div className="pe-view" ref={viewport} data-zoom={zoom} key={current.frame}>
                <div className="pe-scale" style={{width: zoom * 100 + "%", maxWidth: 440 * zoom}}>
                <Crop
                  key={current.frame}
                  item={current}
                  note={note}
                  record={record}
                  disabled={busy || !save || zoom > 1}
                />
              </div></div>
              {zoom > 1 && <p>Scroll to inspect the crop. Return to 1× to draw a box.</p>}
              <div className="pe-line">
                <span>
                  ID {id} · Frame {current.frame} · {stamp(current.seconds)}
                </span>
                <span>
                  {Math.round(current.drone.width)} ×{" "}
                  {Math.round(current.drone.height)} px
                </span>
              </div>
              <div className="pe-strip">
                {frames.map((e, i) => (
                  <button
                    key={e.frame}
                    aria-pressed={i === index}
                    onClick={() => {
                      setZoom(1)
                      select(i)
                      setStatus("")
                    }}
                  >
                    <img src={e.image} alt="" />
                    {stamp(e.seconds)}
                    {summary.supportingFrameIds.includes(e.frame) ? <span>✓ Support</span>
                      : notes.some(n => n.frame === e.frame) ? <span>Reviewed</span> : null}
                  </button>
                ))}
              </div>
            </>
          )
        )}
      </div>
      <div className="pe-panel">
        <small>AI ASSESSMENT · ID {id}</small>
        <h3>Insufficient visual evidence</h3>
        <p>
          No validated attachment detector. Model confidence is unavailable.
        </p>
        <dl>
          <div>
            <dt>Measured frames</dt>
            <dd>{new Set(points.map((p) => p.frame)).size}</dd>
          </div>
          <div>
            <dt>Selected for review</dt>
            <dd>{frames.length}</dd>
          </div>
          <div>
            <dt>Pass image checks</dt>
            <dd>{frames.filter((e) => !e.flags.length).length}</dd>
          </div>
        </dl>
        {current && (
          <p className="pe-quality">
            {current.flags.join(" · ") || "Image checks passed"}
            {current.segment !== id &&
              " · Estimated re-entry from segment " + current.segment}
          </p>
        )}
        <small>MANUAL REVIEW</small>
        <h3>{notes.length ? labels[summary.decision] : "Awaiting review"}</h3>
        <p>
          {summary.supportingFrames} supporting frames · {notes.length} reviewed
        </p>
        {!!notes.length && !summary.supportingFrames && !summary.conflict && (
          <p>For support, check two clear frames from the same segment at least 0.25 s apart.</p>
        )}
        {summary.conflict && (
          <p role="alert">{summary.mismatch
            ? "Attachment positions disagree relative to the drone. Recheck the boxes."
            : "Reviews disagree. Check the marked frames."}</p>
        )}
        {current && (
          <ReviewForm
            key={current.frame}
            item={current}
            note={note}
            disabled={!save || busy}
            record={record}
          />
        )}
        <span role="status">{status}</span>
        {notes.length > 0 && (
          <details>
            <summary>Saved observations</summary>
            {notes.map((n) => (
              <p key={n.frame}>
                Frame {n.frame} · {stamp(n.seconds)} · {labels[n.decision]}
              </p>
            ))}
          </details>
        )}
        <button
          className="button secondary"
          disabled={busy || (!notes.length && !frames.length)}
          onClick={() =>
            saveExport(
              {
                version: 1,
                analysis: result?.id,
                track: id,
                coordinates: "source pixels, top-left xywh",
                ai: {
                  decision: "insufficient",
                  reason: "unvalidated",
                  confidence: null,
                  supportingFrames: 0,
                },
                manual: { ...summary, reviews: notes },
                frames,
              },
              id,
            )
          }
        >
          Export review JSON
        </button>
        <p>
          Includes available crops and saved observations. Keep this file
          private.
        </p>
      </div>
    </div>
  )
}

type EditorProps = {
  item: Evidence
  note?: Review
  disabled: boolean
  record: (decision?: Decision, box?: Box) => Promise<void>
}
function Crop({ item, note, record, disabled }: EditorProps) {
  const { crop } = item
  const start = useRef<{ x: number, y: number } | undefined>(undefined)
  const [draft, setDraft] = useState<Box>()
  const box = draft ?? note?.attachment
  const enabled = !disabled && !item.flags.length
  function point(e: PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    const clamp = (n: number) => Math.max(0, Math.min(1, n))
    return {
      x:
        crop.x + Math.round(crop.width * clamp((e.clientX - r.left) / r.width)),
      y:
        crop.y +
        Math.round(crop.height * clamp((e.clientY - r.top) / r.height)),
    }
  }
  function rect(e: PointerEvent<HTMLDivElement>) {
    const a = start.current!,
      b = point(e)
    return {
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      width: Math.abs(a.x - b.x),
      height: Math.abs(a.y - b.y),
    }
  }
  return (
    <div
      className="pe-crop"
      data-draw={enabled}
      onPointerDown={(e) => {
        if (!enabled || !e.isPrimary || e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        start.current = point(e)
      }}
      onPointerMove={(e) => {
        if (start.current && e.isPrimary) setDraft(rect(e))
      }}
      onPointerCancel={() => {
        start.current = undefined
        setDraft(undefined)
      }}
      onPointerUp={(e) => {
        if (!start.current || !e.isPrimary) return
        const b = rect(e)
        start.current = undefined
        setDraft(undefined)
        if (enabled && b.width >= 3 && b.height >= 3)
          void record("suspected", b)
      }}
    >
      <img
        draggable={false}
        src={item.image}
        alt={"Enlarged original crop at " + stamp(item.seconds)}
      />
      {box && (
        <div
          className="pe-box"
          style={{
            left: ((box.x - crop.x) / crop.width) * 100 + "%",
            top: ((box.y - crop.y) / crop.height) * 100 + "%",
            width: (box.width / crop.width) * 100 + "%",
            height: (box.height / crop.height) * 100 + "%",
          }}
        />
      )}
    </div>
  )
}

function ReviewForm({ item, note, disabled, record }: EditorProps) {
  return (
    <>
      <p>
        {item.flags.length
          ? "Image checks failed. Only an inconclusive review can be saved."
          : "Drag a box around a suspected external payload to save it. Use two clear views at least 0.25 s apart from one segment for support."}
      </p>
      {note && <p>Saved for this frame · {labels[note.decision]}</p>}
      <div className="pe-actions">
        <button
          className="button secondary"
          disabled={disabled || !!item.flags.length}
          onClick={() => record("clear")}
        >
          No visible payload
        </button>
        <button
          className="button secondary"
          disabled={disabled}
          onClick={() => record("insufficient")}
        >
          Insufficient evidence
        </button>
        {note && (
          <button
            className="button ghost"
            disabled={disabled}
            onClick={() => record()}
          >
            Remove review
          </button>
        )}
      </div>
    </>
  )
}
