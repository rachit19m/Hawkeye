import { useLayoutEffect, useRef, useState } from "react"
import { gsap } from "gsap"
import type { AnalysisResult } from "./services/analysis"
import type { Page } from "./App"

const sections = [
  ["Video Analysis", "Playback", "film"],
  ["Tracking & Trajectory", "Flight paths", "flight"],
  ["Payload Assessment", "Payload review", "cargo"],
  ["Dataset & Model", "Dataset & model", "network"],
  ["Event Logs", "History & logs", "archive"],
  ["Overview", "Overview", "summary"],
] as const

function Art({
  kind,
  source,
  result,
}: {
  kind: string
  source?: string
  result: AnalysisResult
}) {
  const [failed, setFailed] = useState(false)
  if (kind === "film")
    return (
      <>
        {source && !failed && (
          <video
            src={source}
            muted
            playsInline
            preload="metadata"
            onError={() => setFailed(true)}
          />
        )}
        <span className="play-symbol">
          <svg width="26" height="26" viewBox="0 0 28 28" fill="currentColor">
            <path d="M8 4 24 14 8 24Z" />
          </svg>
        </span>
      </>
    )
  if (kind === "summary")
    return (
      <div className="result-count">
        {result.frameCount.toLocaleString()} <em>frames</em>
      </div>
    )
  return (
    <svg
      viewBox="0 0 440 270"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      {kind === "flight" && (
        <>
          {Array.from({ length: 27 }, (_, i) => (
            <path
              key={i}
              d={`M-10 ${84 + i * 6} C110 ${30 + i * 9} 172 ${320 - i * 3} 266 ${140 - i * 2} S401 ${134 + i * 5} 470 ${34 + i * 5}`}
              opacity={0.3 + i * 0.025}
            />
          ))}
          <path d="m248 92 61-41-25 70-9-25Z" stroke="none" fill="white" />
        </>
      )}
      {kind === "cargo" && (
        <g transform="translate(220 135)">
          {Array.from({ length: 10 }, (_, i) => (
            <path
              key={i}
              transform={`translate(0 ${i * 6 - 27})`}
              d="m0-65 105 54L0 43-105-11Z"
              fill="#ed5320"
              strokeWidth="2"
            />
          ))}
          <path
            d="M-135-65v-36h36m198 0h36v36m0 129v36h-36m-198 0h-36v-36"
            strokeWidth="3"
          />
        </g>
      )}
      {kind === "network" &&
        Array.from({ length: 30 }, (_, i) => (
          <ellipse
            key={i}
            cx="220"
            cy="135"
            rx="54"
            ry="130"
            transform={`rotate(${6 * i} 220 135)`}
            opacity=".8"
          />
        ))}
      {kind === "archive" &&
        Array.from({ length: 10 }, (_, i) => (
          <rect
            key={i}
            x={84 + i * 14}
            y={84 - i * 5}
            width="157"
            height="151"
            rx="8"
            transform="skewY(-6) translate(0 22)"
            strokeWidth="2"
            fill="#087860"
          />
        ))}
    </svg>
  )
}

const wrap = (n: number) =>
  ((n % sections.length) + sections.length) % sections.length
type Props = {
  source?: string
  result: AnalysisResult
  initial: number
  open: (page: Page, index: number) => void
}

export default function Results({ source, result, initial, open }: Props) {
  const area = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(initial)
  const controls = useRef({ slide: (_delta: number) => {}, dragged: false })
  const ids = new Set(
    result.tracks.map((t) => String(result.reidLinks?.[t.id] ?? t.id)),
  )
  const info = [
    result.annotatedVideoUrl
      ? "Annotated video"
      : source
        ? "Source recording"
        : "Analysis details",
    ids.size
      ? ids.size + " tracked ID" + (ids.size === 1 ? "" : "s")
      : "No tracks detected",
    "Inspect original frames",
    "Explore the detection model",
    "Revisit saved analyses",
    "Review recording statistics",
  ]
  useLayoutEffect(() => {
    const el = area.current!
    const cards = Array.from(
      el.querySelectorAll<HTMLButtonElement>(".result-tile"),
    )
    const reduce = matchMedia("(prefers-reduced-motion: reduce)")
    const spin = { value: initial }
    let destination = initial,
      start = 0,
      origin = 0,
      dragging = false,
      lastWheel = -Infinity
    let width = 0
    const paint = () => {
      // Project a broad arc, wrapping cards on the hidden side of the cylinder.
      const step = 0.305,
        radius = (width + Math.max(12, width * 0.046)) / Math.sin(step)
      cards.forEach((card, index) => {
        const offset = wrap(index - spin.value + 3) - 3
        const angle = offset * step
        const away = Math.abs(offset)
        const z = radius * (Math.cos(angle) - 1)
        card.style.transform = `translate3d(${radius * Math.sin(angle)}px,${away * away * 6}px,${z}px) rotateY(${angle * 57}deg)`
        card.style.opacity = String(Math.max(0, Math.min(1, (2.6 - away) * 2)))
        card.style.visibility = away > 2.6 ? "hidden" : "visible"
        card.style.zIndex = String(Math.round(100 - away * 20))
      })
    }
    const resize = () => {
      width = cards[0].offsetWidth
      paint()
    }
    const go = (i: number) => {
      destination = i
      setActive(wrap(i))
      gsap.to(spin, {
        value: i,
        duration: reduce.matches ? 0 : 0.68,
        overwrite: true,
        ease: "power3.out",
        onUpdate: paint,
      })
    }
    const touch = controls.current
    touch.slide = (delta) => go(destination + delta)
    const down = (e: PointerEvent) => {
      if (!e.isPrimary || e.button !== 0) return
      start = e.clientX
      origin = spin.value
      dragging = true
      touch.dragged = false
    }
    const move = (e: PointerEvent) => {
      if (!dragging || !e.isPrimary) return
      const d = start - e.clientX
      if (!touch.dragged && Math.abs(d) < 7) return
      el.setPointerCapture(e.pointerId)
      touch.dragged = true
      gsap.killTweensOf(spin)
      spin.value = origin + d / (width * 0.74)
      paint()
    }
    const end = (e: PointerEvent) => {
      if (!dragging || !e.isPrimary) return
      dragging = false
      if (touch.dragged) {
        const d = spin.value - origin
        go(Math.round(origin + Math.sign(d) * Math.max(0.55, Math.abs(d))))
      }
    }
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || (Math.abs(e.deltaX) < Math.abs(e.deltaY) && !e.shiftKey))
        return
      const d = e.deltaX || e.deltaY
      if (!d) return
      e.preventDefault()
      if (Math.abs(d) > 3 && e.timeStamp - lastWheel > 350) {
        touch.slide(Math.sign(d))
        lastWheel = e.timeStamp
      }
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    const intro = reduce.matches
      ? null
      : gsap
          .timeline()
          .from(el, {
            opacity: 0,
            y: 30,
            duration: 0.65,
            ease: "power3.out",
            clearProps: "opacity,transform",
          })
          .fromTo(
            el.querySelectorAll(".cover"),
            { clipPath: "inset(0 0 100% 0 round 15px)" },
            {
              clipPath: "inset(0% 0 0% 0 round 15px)",
              duration: 0.74,
              ease: "power3.out",
              clearProps: "clipPath",
            },
            0,
          )
    el.addEventListener("pointerdown", down)
    el.addEventListener("pointermove", move)
    window.addEventListener("pointerup", end)
    window.addEventListener("pointercancel", end)
    el.addEventListener("wheel", wheel, { passive: false })
    return () => {
      intro?.revert()
      gsap.killTweensOf(spin)
      observer.disconnect()
      el.removeEventListener("pointerdown", down)
      el.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", end)
      window.removeEventListener("pointercancel", end)
      el.removeEventListener("wheel", wheel)
    }
  }, [initial])

  return (
    <section
      className="result-deck"
      aria-label="Analysis results"
      aria-roledescription="carousel"
      onKeyDown={(e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return
        e.preventDefault()
        controls.current.slide(e.key === "ArrowRight" ? 1 : -1)
        if ((e.target as HTMLElement).closest(".result-tile"))
          area.current?.focus({ preventScroll: true })
      }}
    >
      <div className="deck-title" role="status">
        <span className="complete-tag">
          <i />
          Analysis complete
        </span>
        <h2>
          Explore your <em>results.</em>
        </h2>
        <p>{result.videoName}</p>
      </div>
      <div
        ref={area}
        className="wheel"
        tabIndex={0}
        aria-label="Rotate with arrow keys or drag. Press Enter to open the selected section."
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && e.key === "Enter")
            open(sections[active][0], active)
        }}
      >
        {sections.map(([page, title, kind], i) => (
          <button
            key={page}
            className={"result-tile " + kind}
            tabIndex={active === i ? 0 : -1}
            aria-label={"Open " + title}
            aria-current={active === i ? "true" : undefined}
            onClick={(e) => {
              if (!e.detail || !controls.current.dragged) open(page, i)
            }}
          >
            <span className="cover" aria-hidden="true">
              <Art kind={kind} result={result} source={source} />
            </span>
            <span className="tile-label">
              {title}
              <b aria-hidden="true">↗</b>
            </span>
            <span className="tile-info">{info[i]}</span>
          </button>
        ))}
      </div>
      <div className="wheel-controls">
        <button
          onClick={() => controls.current.slide(-1)}
          aria-label="Previous section"
        >
          ←
        </button>
        <span aria-live="polite" aria-atomic="true">
          <span className="sr-only">{sections[active][1]}</span>0{active + 1} /
          06
        </span>
        <button
          onClick={() => controls.current.slide(1)}
          aria-label="Next section"
        >
          →
        </button>
      </div>
    </section>
  )
}
