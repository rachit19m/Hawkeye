import { useRef } from "react"
import FlightScene from "./FlightScene"
import { analysisBackend } from "./services/analysis"

type IntroProps = {
  analyze: () => void
  history: () => void
  tracking: () => void
  model: () => void
}

export default function Intro({
  analyze,
  history,
  tracking,
  model,
}: IntroProps) {
  const guide = useRef<HTMLDialogElement>(null)
  const local = !analysisBackend.isConfigured
  return (
    <>
      <section className="hero">
        <div className="wrap stage">
          <div className="hero-copy">
            <h1>
              See every drone.
              <br />
              <em>Track every move.</em>
            </h1>
            <p>
              Detect drones, trace flight paths and inspect possible payloads in
              your video, frame by frame.
            </p>
            <div className="hero-actions">
              <button className="ink-pill" onClick={analyze}>
                Analyze video{" "}
                <span aria-hidden="true">
                  <svg
                    width="17"
                    height="17"
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  >
                    <path d="M4 16 16 4M4 4h12v12" />
                  </svg>
                </span>
              </button>
              <button
                className="guide-link"
                onClick={() => guide.current?.showModal()}
              >
                <svg
                  width="31"
                  height="31"
                  viewBox="0 0 32 32"
                  aria-hidden="true"
                >
                  <circle
                    cx="16"
                    cy="16"
                    r="15"
                    fill="none"
                    stroke="currentColor"
                  />
                  <path d="M13 10.5 22 16l-9 5.5Z" fill="currentColor" />
                </svg>
                How it works
              </button>
            </div>
            <div className="mode-note">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden="true"
              >
                <path d="M12 2 4 5v6c0 5 4 9 8 11 4-2 8-6 8-11V5Z" />
                <path d="m8 12 3 3 5-6" />
              </svg>
              {local
                ? "Processed on this device"
                : "Processed by the connected API"}
              <span>·</span>
              <button onClick={history}>View history</button>
            </div>
          </div>
          <div className="showcase">
            <FlightScene />
            <button className="float-model paper" onClick={model}>
              <svg
                width="34"
                height="34"
                viewBox="0 0 36 36"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden="true"
              >
                <path d="M3 12V4h8m14 0h8v8m0 12v8h-8m-14 0H3v-8" />
                <circle cx="18" cy="18" r="8" />
                <circle cx="18" cy="18" r="3" fill="currentColor" />
              </svg>
              <span>
                Detection model<strong>YOLO11n</strong>
              </span>
            </button>
            <button className="float-path paper" onClick={tracking}>
              <span>
                Flight tracking <b aria-hidden="true">↗</b>
              </span>
              <svg viewBox="0 0 176 63" fill="none" aria-hidden="true">
                <defs>
                  <pattern
                    id="dots"
                    width="8"
                    height="8"
                    patternUnits="userSpaceOnUse"
                  >
                    <circle cx="2" cy="2" r=".75" fill="#c9c8bd" />
                  </pattern>
                </defs>
                <rect width="176" height="63" fill="url(#dots)" />
                <path
                  d="M9 51 C38 49 28 12 61 19 S78 62 113 38 Q130 25 155 15"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeDasharray="4 3"
                />
                <circle cx="9" cy="51" r="4" fill="currentColor" />
                <circle
                  cx="61"
                  cy="19"
                  r="3"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  fill="#fff"
                />
                <path d="m145 10 23-5-10 22-3-12Z" fill="currentColor" />
              </svg>
            </button>
          </div>
        </div>
      </section>
      <div className="wrap stack-line" aria-label="Technology used by Hawkeye">
        <span>Built with</span>
        <b>
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <path d="M1 3 29 9 10 30Z M6 17 15 6 20 19Z M3 10 10 11 7 4 M12 23 8 24 10 18 M22 8 24 14 18 13" />
          </svg>
          Three.js
        </b>
        <b>
          <svg viewBox="0 0 32 32" aria-hidden="true">
            {[0, 60, 120].map((a) => (
              <ellipse
                key={a}
                cx="16"
                cy="16"
                rx="15"
                ry="5.6"
                transform={`rotate(${a} 16 16)`}
              />
            ))}
            <circle cx="16" cy="16" r="2.6" fill="currentColor" />
          </svg>
          React
        </b>
        <b className="onnx">
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <path d="M6 5 26 15 16 29 6 5V19L23 3l3 12-20 4 10 10 7-26" />
            {[
              [6, 5],
              [26, 15],
              [16, 29],
              [6, 19],
              [23, 3],
            ].map(([x, y]) => (
              <circle key={y} cx={x} cy={y} r="2.4" fill="currentColor" />
            ))}
          </svg>
          ONNX <i>Runtime</i>
        </b>
        <b>
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <path
              d="M1 3h11a4 4 0 0 0 8 0h11v28H1Z"
              fill="currentColor"
              stroke="none"
            />
            <text
              x="6"
              y="27"
              fontSize="12"
              fontWeight="750"
              stroke="none"
              fill="var(--bg)"
            >
              WA
            </text>
          </svg>
          WebAssembly
        </b>
        <b className="gsap-word">GSAP</b>
      </div>
      <dialog
        className="guide"
        ref={guide}
        aria-labelledby="guide-title"
        onClick={(e) => {
          if (e.target === guide.current) guide.current.close()
        }}
      >
        <div>
          <button
            className="guide-close"
            onClick={() => guide.current?.close()}
            aria-label="Close guide"
          >
            ×
          </button>
          <h2 id="guide-title">
            How it <em>works</em>
          </h2>
          <ol>
            <li>
              <strong>Choose a recording</strong>
              <p>
                {local
                  ? "Your browser processes the video locally."
                  : "Analysis sends your video to the connected server."}
              </p>
            </li>
            <li>
              <strong>Start analysis</strong>
              <p>Hawkeye looks for drones and links sightings across frames.</p>
            </li>
            <li>
              <strong>Explore your results</strong>
              <p>
                Rotate the cards to review playback, flight paths and payload
                evidence. Attachment review is manual.
              </p>
            </li>
          </ol>
          <button
            className="ink-pill"
            onClick={() => {
              guide.current?.close()
              analyze()
            }}
          >
            Analyze video{" "}
            <span aria-hidden="true">
              <svg
                width="17"
                height="17"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path d="M4 16 16 4M4 4h12v12" />
              </svg>
            </span>
          </button>
        </div>
      </dialog>
    </>
  )
}
