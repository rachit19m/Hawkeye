import { reviewGroups, possibleReturns, type Links } from "./returnReview";
import Parcel from "./Parcel";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  analysisBackend,
  AnalysisBusyError,
  type AnalysisStage,
  type AnalysisEvent,
  type AnalysisResult,
  type AnalysisSettings,
  type DetectionPoint,
} from "./services/analysis";

type Page =
  | "Overview"
  | "Video Analysis"
  | "Tracking & Trajectory"
  | "Payload Assessment"
  | "Event Logs"
  | "Dataset & Model"
  | "Settings";

type IconName =
  | "grid"
  | "video"
  | "target"
  | "route"
  | "package"
  | "list"
  | "database"
  | "settings"
  | "shield"
  | "play"
  | "pause"
  | "restart"
  | "upload"
  | "search"
  | "chevron"
  | "check"
  | "info"
  | "alert"
  | "clock"
  | "file"
  | "sun"
  | "moon";

type Theme = "dark" | "light";
type AnalysisStatus = "idle" | "ready" | "processing" | "completed" | "error";

type SelectedVideo = {
  file: File;
  previewUrl: string;
  duration?: number;
};

type DemoEvent = Omit<AnalysisEvent, "source"> & { source: "demonstration" };

const nav: { name: Page; icon: IconName }[] = [
  { name: "Overview", icon: "grid" },
  { name: "Video Analysis", icon: "video" },
  { name: "Tracking & Trajectory", icon: "route" },
  { name: "Payload Assessment", icon: "package" },
  { name: "Event Logs", icon: "list" },
  { name: "Dataset & Model", icon: "database" },
  { name: "Settings", icon: "settings" },
];

const paths: Record<IconName, React.ReactNode> = {
  grid: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
  video: <><path d="M15 10l4.55-2.28A1 1 0 0121 8.62v6.76a1 1 0 01-1.45.9L15 14"/><rect x="3" y="6" width="12" height="12" rx="2"/></>,
  target: <><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2V5M12 19v3M2 12h3M19 12h3"/></>,
  route: <><circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h3a3 3 0 003-3V9a3 3 0 013-3h1"/></>,
  package: <><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8M12 13v8"/></>,
  list: <><path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/></>,
  database: <><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v7c0 1.66 3.58 3 8 3s8-1.34 8-3V5M4 12v7c0 1.66 3.58 3 8 3s8-1.34 8-3v-7"/></>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.34 1.88l.06.06-2.83 2.83-.06-.06a1.7 1.7 0 00-1.88-.34 1.7 1.7 0 00-1.03 1.56V21h-4v-.08A1.7 1.7 0 009 19.37a1.7 1.7 0 00-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 004.63 15 1.7 1.7 0 003.08 14H3v-4h.08A1.7 1.7 0 004.63 9a1.7 1.7 0 00-.34-1.88l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 009 4.63 1.7 1.7 0 0010 3.08V3h4v.08A1.7 1.7 0 0015 4.63a1.7 1.7 0 001.88-.34l.06-.06 2.83 2.83-.06.06A1.7 1.7 0 0019.37 9 1.7 1.7 0 0020.92 10H21v4h-.08A1.7 1.7 0 0019.4 15z"/></>,
  shield: <><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-5"/></>,
  play: <path d="M8 5l11 7-11 7V5z"/>,
  pause: <><path d="M9 5v14M15 5v14"/></>,
  restart: <><path d="M3 12a9 9 0 109-9 9.3 9.3 0 00-6.4 2.6L3 8"/><path d="M3 3v5h5"/></>,
  upload: <><path d="M12 16V4M7 9l5-5 5 5M4 20h16"/></>,
  search: <><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></>,
  chevron: <path d="M9 18l6-6-6-6"/>,
  check: <path d="M5 12l4 4L19 6"/>,
  info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/></>,
  alert: <><path d="M12 3L2 21h20L12 3z"/><path d="M12 9v5M12 18h.01"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  file: <><path d="M6 2h8l4 4v16H6z"/><path d="M14 2v5h5M9 13h6M9 17h6"/></>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.65 17.65l1.42 1.42M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.65 6.35l1.42-1.42"/></>,
  moon: <path d="M20.5 14.1A8.5 8.5 0 019.9 3.5 8.5 8.5 0 1020.5 14.1z"/>,
};

function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function Button({ children, icon, variant = "primary", onClick, disabled = false }: { children?: React.ReactNode; icon?: IconName; variant?: "primary" | "secondary" | "ghost" | "icon"; onClick?: () => void; disabled?: boolean }) {
  return <button className={`button ${variant}`} onClick={onClick} disabled={disabled}>{icon && <Icon name={icon} size={16}/>} {children}</button>;
}

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`card ${className}`}>{children}</section>;
}

function CardHeader({ title, eyebrow, action }: { title: string; eyebrow?: string; action?: React.ReactNode }) {
  return <div className="card-header"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<div className="card-title">{title}</div></div>{action}</div>;
}

function Badge({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "good" | "warn" | "danger" | "info" | "neutral" }) {
  return <span className={`badge ${tone}`}><span className="status-dot"/>{children}</span>;
}

function Header({ page, theme, setTheme, video, status, onMenu }: { page: Page; theme: Theme; setTheme: (theme: Theme) => void; video: SelectedVideo | null; status: AnalysisStatus; onMenu: () => void }) {
  const statusLabel = status === "processing" ? "Processing" : status === "completed" ? "Completed" : status === "error" ? "Error" : video ? "Not analyzed" : "No video selected";
  return <header className="header-shell">
    <div className="topbar">
      <div>
        <button className="mobile-menu" onClick={onMenu} aria-label="Open navigation"><Icon name="list" size={18}/></button>
        <div className="breadcrumb">Hawkeye <span>/</span> {page}</div>
        <div className="page-title">{page}</div>
      </div>
      <div className="top-status">
        <div className="file-meta"><Icon name="file" size={16}/><div><span>SELECTED VIDEO</span><strong>{video?.file.name ?? "None"}</strong></div></div>
        <div className="divider"/>
        <Badge tone={status === "error" ? "danger" : status === "completed" ? "good" : status === "processing" ? "info" : "neutral"}>{statusLabel}</Badge>
        <div className="prototype">PROTOTYPE</div>
        <button className="theme-toggle" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`} title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}><Icon name={theme === "dark" ? "sun" : "moon"} size={16}/></button>
        <div className="avatar">OP</div>
      </div>
    </div>
  </header>;
}

function Sidebar({ active, setActive, open }: { active: Page; setActive: (p: Page) => void; open: boolean }) {
  return <aside className={`sidebar ${open ? "mobile-open" : ""}`}>
    <div className="brand"><div className="brand-mark"><Icon name="target" size={21}/></div><div><strong>Hawkeye</strong><span>Drone video analysis</span></div></div>
    <div className="nav-label">WORKSPACE</div>
    <nav aria-label="Workspace navigation">{nav.map((item) => <button key={item.name} aria-current={active === item.name ? "page" : undefined} className={`nav-item ${active === item.name ? "active" : ""}`} onClick={() => setActive(item.name)}><Icon name={item.icon}/><span>{item.name}</span>{item.name === "Payload Assessment" && <i>LAB</i>}</button>)}</nav>
    <div className="side-footer">
      <div className="health-row"><span><i className="health-dot"/>System operational</span><small>v0.8.2</small></div>
      <div className="side-note"><Icon name="info" size={15}/><span>Academic prototype<br/>Demonstration environment</span></div>
    </div>
  </aside>;
}

function Metric({ label, value, detail, tone = "default" }: { label: string; value: string; detail: string; tone?: "default" | "cyan" | "green" }) {
  return <Card className="metric"><div className="metric-label">{label}</div><div className={`metric-value ${tone}`}>{value}</div><div className="metric-detail">{detail}</div></Card>;
}

function TrajectoryChart({ compact = false, points }: { compact?: boolean; points?: (DetectionPoint & {rawId?: string})[] }) {
  const plottedPoints = points && points.length ? (() => {
    const xs = points.map(point => point.x);
    const ys = points.map(point => point.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    return points.map((point, i) => {
      const x = 48 + ((point.x - minX) / Math.max(maxX - minX, 1)) * 629;
      const y = 28 + ((point.y - minY) / Math.max(maxY - minY, 1)) * 197;
      const prev = points[i-1];
      const connected = prev && point.frame === prev.frame + 1 && prev.rawId === point.rawId;
      return {x, y, connected};
    });
  })() : null;
  return <div className={`chart ${compact ? "compact" : ""}`}>
    <div className="y-label">Y position (px)</div>
    <svg viewBox="0 0 700 260" preserveAspectRatio="none" role="img" aria-label="Image-space trajectory chart">
      <defs><linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--cyan)" stopOpacity=".2"/><stop offset="100%" stopColor="var(--cyan)" stopOpacity="0"/></linearGradient></defs>
      {[25,75,125,175,225].map(y => <line key={y} x1="45" x2="680" y1={y} y2={y} className="grid-line"/>)}
      {[45,170,295,420,545,680].map(x => <line key={x} x1={x} x2={x} y1="20" y2="230" className="grid-line"/>)}
      {plottedPoints ? <g>
        <path className="chart-line" d={plottedPoints.map(p => (p.connected ? "L" : "M") + p.x + " " + p.y).join(" ")}/>
        {plottedPoints.map((p,i) => !p.connected && <circle key={i} cx={p.x} cy={p.y} r="4" className="chart-point"/>)}
      </g> : points ? null : <>
        <path d="M48 198 C90 203, 115 184, 147 177 S202 167,235 139 S281 130,315 112 S370 88,408 94 S467 75,500 62 S555 57,585 42 S638 38,677 28 L677 230 L48 230Z" fill="url(#area)"/>
        <path d="M48 198 C90 203, 115 184, 147 177 S202 167,235 139 S281 130,315 112 S370 88,408 94 S467 75,500 62 S555 57,585 42 S638 38,677 28" className="chart-line"/>
        {[["48","198"],["147","177"],["235","139"],["315","112"],["408","94"],["500","62"],["585","42"],["677","28"]].map(([x,y],i) => <circle key={i} cx={x} cy={y} r="4" className="chart-point"/>)}
      </>}
    </svg>
    <div className="x-label">X position (px) · image-space coordinates</div>
  </div>;
}

function VideoMonitor({ playing, setPlaying }: { playing: boolean; setPlaying: (v: boolean) => void }) {
  return <div className="video-monitor">
    <div className="video-scene">
      <div className="scene-grid"/>
      <div className="cloud cloud-one"/><div className="cloud cloud-two"/>
      <div className="horizon back"/><div className="horizon front"/>
      <div className="drone">
        <span className="rotor left"/><span className="rotor right"/><span className="arm left"/><span className="arm right"/><span className="body"/>
      </div>
      <div className="bbox"><span/><i className="corner a"/><i className="corner b"/><i className="corner c"/><i className="corner d"/></div>
      <div className="detect-label"><strong>DRONE ID 01</strong><span>85.2%</span></div>
      <div className="feed-label"><span className="red-dot"/> ANALYSIS REPLAY <i>FRAME 301 / 301</i></div>
      <div className="crosshair h"/><div className="crosshair v"/>
    </div>
    <div className="video-controls">
      <Button variant="icon" icon="restart"/>
      <Button variant="icon" icon={playing ? "pause" : "play"} onClick={() => setPlaying(!playing)}/>
      <span className="time">00:10 / 00:10</span>
      <div className="timeline"><span/></div>
      <span className="quality">1080P</span>
    </div>
  </div>;
}

const detections = [
  ["00:00:10.03", "301", "Drone ID 01", "85.2%", "Persistent track", "Unreviewed"],
  ["00:00:07.90", "238", "Drone ID 01", "87.1%", "Tracking stable", "Verified"],
  ["00:00:04.43", "134", "Drone ID 01", "83.8%", "Tracking stable", "Verified"],
  ["00:00:01.20", "37", "Drone ID 01", "79.4%", "Track initiated", "Verified"],
];

const demoEvents: DemoEvent[] = [
  { id: "demo-301", timestamp: "2025-03-02T14:32:08", videoTime: "00:00:10.03", video: "campus_perimeter_01.mp4", trackId: "Drone ID 01", confidence: .852, frames: 301, status: "Persistent track", verification: "Unreviewed", source: "demonstration", evidence: "Track exceeded the 30-frame demonstration persistence threshold." },
  { id: "demo-238", timestamp: "2025-03-02T14:32:05", videoTime: "00:00:07.90", video: "campus_perimeter_01.mp4", trackId: "Drone ID 01", confidence: .871, frames: 238, status: "Tracking stable", verification: "Verified", source: "demonstration", evidence: "The same BoT-SORT ID was associated with the detection." },
  { id: "demo-134", timestamp: "2025-03-02T14:32:02", videoTime: "00:00:04.43", video: "campus_perimeter_01.mp4", trackId: "Drone ID 01", confidence: .838, frames: 134, status: "Tracking stable", verification: "Verified", source: "demonstration", evidence: "Recorded frame-level detection from the single test video." },
  { id: "demo-37", timestamp: "2025-03-02T14:31:59", videoTime: "00:00:01.20", video: "campus_perimeter_01.mp4", trackId: "Drone ID 01", confidence: .794, frames: 37, status: "Track initiated", verification: "Verified", source: "demonstration", evidence: "Initial portion of the demonstration track." },
];

function DataTable({ events = demoEvents.slice(0,3), interactive = false }: { events?: (AnalysisEvent | DemoEvent)[]; interactive?: boolean }) {
  const [expanded, setExpanded] = useState<number | null>(null);
  const toggle = (index: number) => interactive && setExpanded(expanded === index ? null : index);
  return <div className="table-wrap"><table><thead><tr><th>VIDEO TIME</th><th>FRAMES</th><th>TRACK</th><th>CONFIDENCE</th><th>STATUS</th><th>REVIEW</th></tr></thead><tbody>{events.map((record, i) => <Fragment key={record.id}><tr className={interactive ? "clickable-row" : ""} tabIndex={interactive ? 0 : undefined} onClick={() => toggle(i)} onKeyDown={event => { if (interactive && (event.key === "Enter" || event.key === " ")) toggle(i); }}><td>{record.videoTime}</td><td>{record.frames}</td><td>{record.trackId}</td><td><span className="confidence">{(record.confidence*100).toFixed(1)}%</span></td><td><Badge tone={record.status.toLowerCase().includes("persistent") ? "warn" : "good"}>{record.status}</Badge></td><td>{record.verification}</td></tr>{expanded === i && <tr className="event-detail-row"><td colSpan={6}><div><strong>Event detail</strong><span>{record.evidence ?? "No additional evidence was returned for this event."}</span><small>{record.source === "demonstration" ? "In-memory demonstration record; not persisted." : "Current analysis result."}</small></div></td></tr>}</Fragment>)}</tbody></table></div>;
}

function AssessmentCard() {
  return <Card className="assessment">
    <CardHeader title="Track Persistent — Continue Monitoring" eyebrow="PRELIMINARY ASSESSMENT" action={<Badge tone="warn">Operator review</Badge>}/>
    <p className="muted">The track was detected in 301 frames, exceeding the basic 30-frame persistence rule.</p>
    <div className="evidence-grid">
      <div><span>TRACK CONTINUITY</span><strong>Persistent</strong><small>301 detected frames</small></div>
      <div><span>MEAN CONFIDENCE</span><strong>85.2%</strong><small>Single-video result</small></div>
      <div><span>MOVEMENT</span><strong>Stable</strong><small>3.26 px / frame avg.</small></div>
    </div>
    <div className="limitation"><Icon name="info" size={17}/><div><strong>Missing evidence</strong><span>No payload analysis or contextual intent assessment is available.</span></div></div>
    <div className="recommend"><span>RECOMMENDED ACTION</span><strong>Continue observation and complete operator verification.</strong></div>
  </Card>;
}

function MotionArt() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0, width = 0, height = 0, start = 0;
    let pointer: { x: number; y: number } | null = null;
    const host = canvas.parentElement!;
    const draw = (time: number) => {
      if (!start) start = time;
      const t = reduced.matches ? 0 : Math.min((time - start) / 1000, 5);
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = getComputedStyle(canvas).color;
      for (let row = 0; row < 18; row++) {
        for (let col = 0; col < 30; col++) {
          let x = width * (.12 + col / 34);
          let y = height * (.15 + row / 25) + Math.sin(col * .28 + row * .22 + t * .7) * height * .07;
          if (pointer && !reduced.matches) {
            const dx = x - pointer.x, dy = y - pointer.y;
            const d = Math.hypot(dx, dy);
            if (d > 0 && d < 90) { const force = (90 - d) * .35 / d; x += dx * force; y += dy * force; }
          }
          ctx.globalAlpha = .12 + .42 * Math.sin(Math.PI * col / 30) * Math.sin(Math.PI * row / 18);
          ctx.beginPath(); ctx.arc(x, y, 1.2, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    };
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = rect.width; height = rect.height;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      draw(performance.now());
    };
    const tick = (time: number) => { draw(time); if (!reduced.matches && time - start < 5000) frame = requestAnimationFrame(tick); };
    const move = (event: PointerEvent) => { if (reduced.matches || event.pointerType === "touch") return; const rect = canvas.getBoundingClientRect(); pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top }; draw(performance.now()); };
    const leave = () => { pointer = null; draw(performance.now()); };
    const motionChange = () => { cancelAnimationFrame(frame); start = 0; pointer = null; if (reduced.matches) draw(performance.now()); else frame = requestAnimationFrame(tick); };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas); resize(); motionChange();
    host.addEventListener("pointermove", move); host.addEventListener("pointerleave", leave);
    reduced.addEventListener("change", motionChange);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); host.removeEventListener("pointermove", move); host.removeEventListener("pointerleave", leave); reduced.removeEventListener("change", motionChange); };
  }, []);
  return <canvas ref={canvasRef} className="motion-canvas" aria-hidden="true"/>;
}

function Overview({ openPage, video, status, result }: { openPage: (p: Page) => void; video: SelectedVideo | null; status: AnalysisStatus; result: AnalysisResult | null }) {
  const track = result?.tracks[0];
  const isDemo = !video && !result;
  const frameCount = result?.frameCount ?? (isDemo ? 301 : 0);
  const detectionCount = track?.detections.length ?? (isDemo ? 301 : 0);
  const meanConfidence = track?.detections.length ? track.detections.reduce((sum, item) => sum + item.confidence, 0) / track.detections.length : isDemo ? .852 : null;
  return <div className="content">
    <section className="motion-hero"><MotionArt/><div className="motion-copy"><span>ACADEMIC RESEARCH PLATFORM</span><h1>Hawkeye.</h1><p>Computer vision research, in focus.</p></div></section><div className="practical-heading"><div><div className="section-title">Analysis overview</div><p>{video ? `${video.file.name} is selected. ${status === "completed" ? "Analysis results are available." : "It has not been successfully analyzed."}` : "Review demonstration results or select a prerecorded video for analysis."}</p></div><Button icon="play" onClick={() => openPage("Video Analysis")}>Open video analysis</Button></div>
    {isDemo && <div className="notice"><Icon name="info" size={16}/><span><strong>Demonstration data:</strong> Values shown below are from one 301-frame test video and are not overall model-performance metrics.</span></div>}
    {video && !result && <div className="notice"><Icon name="info" size={16}/><span><strong>No analysis result:</strong> Selecting a file does not process it. Connect the Python pipeline through an API before starting analysis.</span></div>}
    <div className="metrics-grid"><Metric label="PROCESSED VIDEOS" value={result ? "01" : isDemo ? "01" : "00"} detail={isDemo ? "Demonstration record" : result ? "Current session" : "No completed result"}/><Metric label="DETECTED TRACKS" value={String(result?.tracks.length ?? (isDemo ? 1 : 0)).padStart(2,"0")} detail={isDemo ? "Demonstration data" : result ? "Analysis result" : "No result"}/><Metric label="FRAMES PROCESSED" value={String(frameCount)} detail={isDemo ? "Single test video" : result ? "Analysis result" : "Not processed"}/><Metric label="ANALYSIS STATUS" value={isDemo ? "Demo" : status === "completed" ? "Completed" : status === "processing" ? "Processing" : status === "error" ? "Error" : "Not run"} detail={analysisBackend.label}/></div>
    <Card className="latest-analysis"><CardHeader title={result ? "Latest analysis" : video ? "Selected source video" : "Demonstration analysis"} eyebrow={result?.videoName ?? video?.file.name ?? "CAMPUS_PERIMETER_01.MP4"} action={<Badge tone={result ? "good" : video ? "warn" : "info"}>{result ? "Completed" : video ? "Not analyzed" : "Demonstration"}</Badge>}/><div className="latest-analysis-grid"><div className="overview-frame">{result?.annotatedVideoUrl ? <video src={result.annotatedVideoUrl} controls aria-label="Annotated analysis result"/> : video ? <video src={video.previewUrl} controls aria-label="Selected source video"/> : <div className="analysis-empty"><Icon name="video" size={32}/><strong>Demonstration image unavailable</strong><span>Select a prerecorded video to preview it here.</span></div>}{isDemo && <div className="frame-caption">Demonstration record · image unavailable</div>}{video && !result && <div className="frame-caption">Source preview · not analyzed</div>}</div><div className="analysis-summary"><div className="summary-heading">{isDemo ? "Demonstration result" : result ? "Analysis result" : "Awaiting analysis"}</div><div className="summary-list"><div><span>Detected track</span><strong>{track ? `Track ${track.id}` : isDemo ? "Drone ID 01" : "—"}</strong></div><div><span>Frames detected</span><strong>{detectionCount || "—"}</strong></div><div><span>Mean confidence</span><strong>{meanConfidence === null ? "—" : `${(meanConfidence * 100).toFixed(1)}%`}</strong></div><div><span>Monitoring rule</span><strong>{result?.assessment?.status ?? (isDemo ? "Persistent track" : "Not assessed")}</strong></div></div><div className="limitation"><Icon name="info" size={17}/><div><strong>Prototype scope</strong><span>Track persistence is a monitoring rule, not a threat, payload, or intent assessment.</span></div></div><Button variant="secondary" onClick={() => openPage("Tracking & Trajectory")}>View tracking data</Button></div></div></Card>
    <div className="overview-grid practical">
      <Card className="events-card"><CardHeader title="Recent events" eyebrow={result?.events.length ? "CURRENT ANALYSIS" : "DEMONSTRATION DATA"} action={<Button variant="ghost" onClick={() => openPage("Event Logs")}>View all <Icon name="chevron" size={14}/></Button>}/><DataTable events={result?.events.length ? result.events.slice(0,3) : undefined} interactive/></Card>
      <Card className="system-card"><CardHeader title="System status" eyebrow="PROCESSING PIPELINE"/><div className="pipeline">{[["Detection model","YOLO11n available locally","good"],["Object tracking",analysisBackend.isConfigured ? "BoT-SORT pipeline" : "Overlap + Re-ID","good"],["Processing",analysisBackend.isConfigured ? "API" : "On device","good"],["Payload analysis","Controlled comparison","warn"]].map(([a,b,t])=><div key={a}><span><i className={`pipe-dot ${t}`}/>{a}</span><strong>{b}</strong></div>)}</div></Card>
    </div>
  </div>;
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function VideoAnalysis({ progress, video, status, result, settings, onSelectVideo, onReset, onRun, stage, requestError, onDuration }: { video: SelectedVideo | null; status: AnalysisStatus; result: AnalysisResult | null; settings: AnalysisSettings; onSelectVideo: (file: File) => void; onReset: () => void; onRun: () => void; progress: number; stage: AnalysisStage; requestError: string | null; onDuration: (duration: number) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const processing = status === "processing";
  const [failedPreview, setFailedPreview] = useState<string | null>(null);
  const annotatedUrl = result?.annotatedVideoUrl;
  const [sourceForResult, setSourceForResult] = useState<string | null>(null);
  const showingAnnotated = Boolean(annotatedUrl && sourceForResult !== annotatedUrl);
  const previewSource = showingAnnotated ? annotatedUrl : video?.previewUrl;
  const stageLabel = !analysisBackend.isConfigured ? { uploading: "Loading drone model", processing: "Analyzing on device · "+progress+"%", loading: "Preparing results" }[stage] : { uploading: "Uploading video", processing: "Analyzing video", loading: "Loading results" }[stage];
  const track = result?.tracks[0];
  const lastDetection = track?.detections.at(-1);
  const meanConfidence = track?.detections.length ? track.detections.reduce((sum, item) => sum + item.confidence, 0) / track.detections.length : null;

  const handleFile = (file?: File) => {
    if (!file) return;
    if (!/\.(mp4|mov|avi|mkv|webm)$/i.test(file.name)) {
      setMessage("Select an MP4, MOV, AVI, MKV, or WebM video.");
      return;
    }
    if (file.size === 0 || file.size > 500 * 1024 * 1024) {
      setMessage(file.size === 0 ? "The selected video is empty." : "Select a video no larger than 500 MB.");
      return;
    }
    setMessage(null);
    onSelectVideo(file);
  };

  const reset = () => {
    setMessage(null);
    onReset();
    if (inputRef.current) inputRef.current.value = "";
  };

  return <div className="content">
    <input ref={inputRef} className="visually-hidden" type="file" accept=".mp4,.mov,.avi,.mkv,.webm" onChange={(event) => { handleFile(event.target.files?.[0]); event.target.value = ""; }}/>
    <div className="workflow">
      <Card className="file-picker"><div className="file-icon"><Icon name="video" size={22}/></div><div><span>{video ? "SELECTED INPUT" : "NO VIDEO SELECTED"}</span><strong>{video?.file.name ?? "Choose a prerecorded video"}</strong><small>{video ? `${formatFileSize(video.file.size)} · ${video.file.type || "Video file"}${video.duration ? ` · ${video.duration.toFixed(1)} sec` : ""}` : "MP4, MOV, AVI, MKV, or WebM · Up to 500 MB"}</small></div><Button variant="secondary" icon="upload" onClick={() => inputRef.current?.click()}>{video ? "Select another" : "Select video"}</Button>{video && <Button variant="ghost" onClick={reset}>Reset</Button>}</Card>
      <Button icon="play" onClick={() => { setMessage(null); onRun(); }} disabled={!video || processing}>{processing ? "Processing…" : "Start analysis"}</Button>
    </div>
    {!analysisBackend.isConfigured && <div className="notice"><Icon name="info" size={16}/><span><strong>On-device analysis · Experimental Re-ID.</strong> Video stays in this browser. Use a short H.264 MP4 in desktop Chrome or Edge. Keep this tab open while processing.</span></div>}
    {(message || requestError) && <div className="notice error-notice" role="alert"><Icon name="alert" size={16}/><span>{message || requestError}</span></div>}
    {processing && <div className="progress indeterminate" role="status" aria-live="polite"><div><span className="processing-label"><i className="processing-dot"/>{stageLabel}</span></div><i><span/></i></div>}
    <div className="analysis-layout">
      <Card className="analysis-video">
        <CardHeader title={showingAnnotated ? "Annotated result" : "Source video"} eyebrow="PRERECORDED VIDEO" action={<Badge tone={result ? "good" : video ? "warn" : "neutral"}>{result ? "Processed" : video ? "Not analyzed" : "Empty"}</Badge>}/>
        {previewSource ? <div className="source-video-wrap">
            {failedPreview === previewSource
              ? <div><p role="status">This browser could not play the video. {showingAnnotated ? "Download it to open in a media player." : result ? "Try the annotated result to view the processed clip." : "You can still submit it for analysis."}</p><Button variant="secondary" onClick={() => setFailedPreview(null)}>Retry playback</Button></div>
              : <Playback key={previewSource} className="source-video" src={previewSource} controls playsInline preload="metadata"
                  aria-label={showingAnnotated ? "Annotated analysis video" : "Selected source video"}
                  onError={() => setFailedPreview(previewSource)}
                  onDuration={showingAnnotated ? undefined : onDuration}/>}
            {annotatedUrl && video && <Button variant="secondary" onClick={() => setSourceForResult(showingAnnotated ? annotatedUrl : null)}>
              {showingAnnotated ? "Show source video" : "Show annotated result"}
            </Button>}
            {annotatedUrl && <a href={annotatedUrl.startsWith("blob:") ? annotatedUrl : `${annotatedUrl}?download=true`} download={annotatedUrl.startsWith("blob:") ? "hawkeye.webm" : true}>Download annotated video</a>}
          </div> : <div className="analysis-empty"><Icon name="video" size={28}/><strong>No video selected</strong><span>Select a prerecorded video to preview it here.</span></div>}
      </Card>
      <div className="right-stack">
        <Card><CardHeader title="Detection result" eyebrow={track ? `TRACK ${track.id}` : "NO RESULT"}/>{track && lastDetection ? <><div className="detection-score"><div><span>MEAN CONFIDENCE</span><strong>{((meanConfidence ?? 0) * 100).toFixed(1)}%</strong></div></div><div className="data-list"><div><span>Last centre coordinate</span><strong>{lastDetection.x.toFixed(0)} × {lastDetection.y.toFixed(0)} px</strong></div><div><span>Frame range</span><strong>{track.detections[0]?.frame ?? "—"}–{lastDetection.frame}</strong></div><div><span>Detection count</span><strong>{track.detections.length}</strong></div><div><span>Track ID</span><strong>{track.id}</strong></div></div></> : <div className="compact-empty"><Icon name="target" size={22}/><strong>No detection result</strong><span>Results appear only after Hawkeye processes a video.</span></div>}</Card>
        <Card><CardHeader title="Analysis configuration" eyebrow="PIPELINE"/><div className="data-list"><div><span>Detection model</span><strong>Custom YOLO11n</strong></div><div><span>Tracking method</span><strong>{analysisBackend.isConfigured ? "BoT-SORT" : "Overlap + Re-ID"}</strong></div><div><span>Confidence threshold</span><strong>{(result?.analysisOptions ?? settings).confidenceThreshold.toFixed(2)}</strong></div><div><span>Persistence threshold</span><strong>{(result?.analysisOptions ?? settings).persistenceFrames} frames</strong></div></div></Card>
      </div>
    </div>
    {result?.reidLinks && <div className="notice">Automatic Re-ID · {Object.keys(result.reidLinks).length} estimated links. Review in Tracking &amp; Trajectory. Track statistics use raw IDs.</div>}
    {result?.assessment ? <Card className="assessment"><CardHeader title={result.assessment.status} eyebrow="BASIC PERSISTENCE ASSESSMENT" action={<Badge tone="warn">Monitoring rule</Badge>}/><p className="muted">{result.assessment.explanation ?? `The track was detected in ${result.assessment.detectedFrames} frames against a threshold of ${result.assessment.thresholdFrames}.`}</p><div className="limitation"><Icon name="info" size={17}/><div><strong>Not a threat assessment</strong><span>Persistence does not establish payload presence, malicious intent, or danger.</span></div></div></Card> : <div className="empty-strip"><Icon name="info" size={17}/><span>No assessment is available until an analysis completes successfully.</span></div>}
  </div>;
}

function Trajectory({ result, links, setLinks }: {
  result: AnalysisResult | null; links: Links; setLinks: (value: Links) => void;
}) {
  const [view, setView] = useState<"trajectory" | "detections">("trajectory");
  const [selectedTrackId, setSelectedTrackId] = useState("");
  const [highlightFrame, setHighlightFrame] = useState<number | null>(null);
  const [candidate, setCandidate] = useState("");
  const groups = useMemo(() => reviewGroups(result?.tracks ?? [], links), [result, links]);
  const track = groups.find(item => item.id === selectedTrackId) ?? groups[0];
  const points = track?.detections ?? [];
  const returns = track ? possibleReturns(track, groups) : [];
  const match = returns.find(item => item.next.id === candidate);
  const movements = points.slice(1).flatMap((point, index) => {
    const prev = points[index];
    if (point.frame !== prev.frame + 1 || point.rawId !== prev.rawId) return [];
    return [{ from: prev.frame, to: point.frame, distance: Math.hypot(point.x - prev.x, point.y - prev.y) }];
  });
  const sortedMovement = [...movements].sort((a,b) => a.distance - b.distance);
  const averageMovement = movements.length ? movements.reduce((sum,item) => sum + item.distance, 0) / movements.length : null;
  const medianMovement = sortedMovement.length ? sortedMovement[Math.floor(sortedMovement.length / 2)].distance : null;
  const maximumMovement = sortedMovement.at(-1)?.distance ?? null;
  const meanConfidence = points.length ? points.reduce((sum,item) => sum + item.confidence, 0) / points.length : null;
  const largeMovements = [...movements].sort((a,b) => b.distance - a.distance).slice(0,3);
  const exportCsv = () => {
    if (!points.length) return;
    const rows = ["frame,x,y,width,height,confidence,raw_track_id,review_id", ...points.map(point => [point.frame,point.x,point.y,point.width ?? "",point.height ?? "",point.confidence,point.rawId,track?.id].join(","))];
    const url = URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${result?.videoName.replace(/\.[^.]+$/, "") ?? "movement"}-track-${track?.id}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };
  return <div className="content">
    <div className="section-lead"><div><Badge tone={track ? "good" : "info"}>{track ? "Analysis result" : "Demonstration data"}</Badge><div className="section-title">{track ? `Track ${track.id}` : "Tracking & trajectory"}</div><p>{track ? `Coordinate data from ${result?.videoName}.` : "No analysis result is loaded. The chart below is a labelled demonstration from the single test video."}</p></div><div className="trajectory-actions">{groups.length > 1 && <select value={track?.id} onChange={event => {setSelectedTrackId(event.target.value); setCandidate(""); setHighlightFrame(null)}} aria-label="Select track">{groups.map(item => <option key={item.id} value={item.id}>Track {item.id}</option>)}</select>}<div className="view-switch"><button className={view === "trajectory" ? "active" : ""} onClick={() => setView("trajectory")}>Trajectory</button><button className={view === "detections" ? "active" : ""} onClick={() => setView("detections")}>Frame detections</button></div></div></div>
    {track && points.length > 0 && <Card>
      <CardHeader title="Return review" eyebrow={`REVIEW ID ${track.id} · RAW TRACKS ${track.parts.map(p => p.id).join(", ")}`}/>
      {track.parts.some(part => String(result?.reidLinks?.[part.id]) === track.id) &&
        <p role="status">Automatic Re-ID · Estimated from appearance. Separate linked tracks to undo in this view. The annotated video retains the original estimate.</p>}
      <p>Last seen at frame {points.at(-1)?.frame}. Compare the video before linking a later track. Similar size and position cannot prove identity. Links last until reset, a new run or reload.</p>
      {returns.length ? <div className="trajectory-actions" style={{flexWrap:"wrap",marginTop:12}}>
        <select aria-label="Possible return" style={{maxWidth:"100%"}} value={candidate} onChange={e => setCandidate(e.target.value)}>
          <option value="">Review a later track</option>
          {returns.map(r => <option key={r.next.id} value={r.next.id}>Track {r.next.id} · frame {r.frame}{r.nearby ? " · nearby, similar size" : ""}</option>)}
        </select>
        {match && <span>{match.gap} missing frames · {match.distance.toFixed(1)} px apart</span>}
        <Button disabled={!match} onClick={() => {
          if (!match) return;
          const updated = new Map(links);
          for (const part of match.next.parts) updated.set(part.id, track.id);
          setLinks(updated); setCandidate("");
        }}>Link under ID {track.id}</Button>
      </div> : <p>No later non-overlapping track available.</p>}
      {track.parts.length > 1 && <Button variant="secondary" onClick={() => {
        const updated = new Map(links);
        for (const part of track.parts) updated.delete(part.id);
        setLinks(updated); setCandidate("");
      }}>Separate linked tracks</Button>}
    </Card>}
    <div className="notice"><Icon name="info" size={16}/><span>All movement values are measured in <strong>image-space pixels</strong>. They do not represent real-world speed, altitude, GPS position, or physical distance.</span></div>
    <div className="data-summary"><div><span>Detected frames</span><strong>{track ? points.length : 301}</strong><small>{track ? `${points[0]?.frame ?? "—"}–${points.at(-1)?.frame ?? "—"}` : "Demonstration value"}</small></div><div><span>Mean confidence</span><strong>{meanConfidence !== null ? `${(meanConfidence * 100).toFixed(1)}%` : "85.2%"}</strong><small>{track ? "Calculated from detections" : "Demonstration value"}</small></div><div><span>Average movement</span><strong>{averageMovement !== null ? `${averageMovement.toFixed(2)} px` : "3.26 px"}</strong><small>{track ? "Calculated per frame" : "Demonstration value"}</small></div><div><span>Median movement</span><strong>{medianMovement !== null ? `${medianMovement.toFixed(2)} px` : "—"}</strong><small>{track ? "Calculated per frame" : "Not recorded in demo"}</small></div><div><span>Maximum displacement</span><strong>{maximumMovement !== null ? `${maximumMovement.toFixed(2)} px` : "7.50 px"}</strong><small>{track ? "Calculated frame-to-frame" : "Demonstration value"}</small></div></div>
    {view === "trajectory" ? <>
      <div className="split-grid wide-left"><Card><CardHeader title="Horizontal vs. vertical position" eyebrow={track ? `TRACK ${track.id} · ${points.length} POINTS` : "DEMONSTRATION TRAJECTORY"}/><TrajectoryChart points={track ? points : undefined}/></Card><Card><CardHeader title="Track information" eyebrow="RECORDED COORDINATES"/>{track ? <div className="data-list"><div><span>First detected frame</span><strong>{points[0]?.frame ?? "—"}</strong></div><div><span>Last detected frame</span><strong>{points.at(-1)?.frame ?? "—"}</strong></div><div><span>Coordinate rows</span><strong>{points.length}</strong></div><div><span>CSV output</span><strong>{result?.movementCsvUrl && analysisBackend.isConfigured ? "Backend file available" : "Generated in browser"}</strong></div></div> : <div className="compact-empty"><Icon name="route" size={22}/><strong>No coordinate file loaded</strong><span>Direction percentages and continuity metrics are not shown without actual movement rows.</span></div>}</Card></div>
      <Card><CardHeader title="Large movement review" eyebrow="CALCULATED DISPLACEMENTS" action={track ? <Badge tone="warn">{largeMovements.length} observations</Badge> : <Badge>Unavailable</Badge>}/>{track && largeMovements.length ? <div className="review-list">{largeMovements.map((movement,i)=><div key={`${movement.from}-${movement.to}`}><div className="event-index">{String(i+1).padStart(2,"0")}</div><div><strong>Frame {movement.from} → {movement.to}</strong><span>Calculated from centre coordinates</span></div><b>{movement.distance.toFixed(2)} px</b><Button variant="ghost" onClick={() => { setHighlightFrame(movement.to); setView("detections"); }}>Review frame <Icon name="chevron" size={14}/></Button></div>)}</div> : <div className="compact-empty"><Icon name="info" size={22}/><strong>No frame-level movement observations</strong><span>Connect a valid movement result to calculate and review displacement rows.</span></div>}</Card>
    </> : <Card><CardHeader title="Frame-by-frame detections" eyebrow={track ? `TRACK ${track.id}` : "NO RESULT LOADED"} action={<div className="table-actions"><Button variant="secondary" onClick={exportCsv} disabled={!points.length}>Download CSV</Button></div>}/>{track && points.length ? <div className="table-wrap"><table><thead><tr><th>FRAME</th><th>RAW ID</th><th>CENTRE X</th><th>CENTRE Y</th><th>BOX WIDTH</th><th>BOX HEIGHT</th><th>CONFIDENCE</th></tr></thead><tbody>{points.map(point => <tr key={point.frame} className={highlightFrame === point.frame ? "highlight-row" : ""}><td>{point.frame}</td><td>{point.rawId}</td><td>{point.x.toFixed(1)} px</td><td>{point.y.toFixed(1)} px</td><td>{point.width?.toFixed(1) ?? "—"}</td><td>{point.height?.toFixed(1) ?? "—"}</td><td><span className="confidence">{(point.confidence * 100).toFixed(1)}%</span></td></tr>)}</tbody></table></div> : <div className="analysis-empty"><Icon name="list" size={25}/><strong>No frame detections available</strong><span>Run an analysis that returns movement coordinates to populate this table.</span></div>}</Card>}
  </div>;
}

function TrackSummary({ result }: { result: AnalysisResult | null }) {
  return <div className="content">
    {result?.assessment && <Card className="assessment-result"><CardHeader title={result.assessment.status} eyebrow="BASIC TRACK-PERSISTENCE RESULT" action={<Badge tone="warn">Not a threat score</Badge>}/><div className="data-list"><div><span>Detected frames</span><strong>{result.assessment.detectedFrames}</strong></div><div><span>Persistence threshold</span><strong>{result.assessment.thresholdFrames} frames</strong></div><div><span>Rule result</span><strong>{result.assessment.persistent ? "Persistent track" : "Below threshold"}</strong></div></div><div className="limitation"><Icon name="info" size={17}/><div><strong>Limited monitoring rule</strong><span>This result does not indicate a payload, attachment, threat, or intent.</span></div></div></Card>}
  </div>;
}

function Playback({ onDuration, ...props }: React.VideoHTMLAttributes<HTMLVideoElement> & { onDuration?: (seconds: number) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [rate, setRate] = useState(1);
  const [resolution, setResolution] = useState("");
  return <>
    <video {...props} ref={ref} onLoadedMetadata={({ currentTarget: v }) => {
      if (v.videoWidth) setResolution(v.videoWidth + " × " + v.videoHeight);
      onDuration?.(v.duration);
    }} onRateChange={event => setRate(event.currentTarget.playbackRate)} />
    <label>Playback speed <select value={rate} onChange={event => {
      if (ref.current) ref.current.playbackRate = Number(event.target.value);
    }}>
      {[0.25, 0.5, 1, 1.5, 2].map(n => <option key={n} value={n}>{n}×</option>)}
    </select></label> {resolution}
  </>;
}

function Logs({ result }: { result: AnalysisResult | null }) {
  const [query, setQuery] = useState("");
  const [videoFilter, setVideoFilter] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [trackFilter, setTrackFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const records: (AnalysisEvent | DemoEvent)[] = result?.events.length ? result.events : demoEvents;
  const filtered = useMemo(() => records.filter(record => {
    const searchable = Object.values(record).join(" ").toLowerCase();
    return searchable.includes(query.toLowerCase())
      && (!videoFilter || record.video === videoFilter)
      && (!dateFilter || record.timestamp.slice(0,10) === dateFilter)
      && (!trackFilter || record.trackId === trackFilter)
      && (!statusFilter || record.status === statusFilter);
  }), [records, query, videoFilter, dateFilter, trackFilter, statusFilter]);
  const clearFilters = () => { setQuery(""); setVideoFilter(""); setDateFilter(""); setTrackFilter(""); setStatusFilter(""); };
  const exportLog = () => {
    if (!filtered.length) return;
    const header = ["timestamp","video_time","video","track_id","confidence","frames","status","verification","source"];
    const rows = filtered.map(record => [record.timestamp,record.videoTime,record.video,record.trackId,record.confidence,record.frames,record.status,record.verification,record.source].map(value => `"${String(value).replace(/"/g,'""')}"`).join(","));
    const url = URL.createObjectURL(new Blob([[header.join(","),...rows].join("\n")], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "hawkeye-events.csv";
    link.click();
    URL.revokeObjectURL(url);
  };
  const unique = (key: "video" | "trackId" | "status") => [...new Set(records.map(record => record[key]))];
  return <div className="content">
    <div className="filterbar"><div className="search large"><Icon name="search" size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} aria-label="Search logs" placeholder="Search available event fields…"/></div><select value={videoFilter} onChange={e=>setVideoFilter(e.target.value)} aria-label="Filter by video"><option value="">All videos</option>{unique("video").map(value=><option key={value}>{value}</option>)}</select><input className="date-filter" type="date" value={dateFilter} onChange={e=>setDateFilter(e.target.value)} aria-label="Filter by date"/><select value={trackFilter} onChange={e=>setTrackFilter(e.target.value)} aria-label="Filter by track"><option value="">All tracks</option>{unique("trackId").map(value=><option key={value}>{value}</option>)}</select><select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)} aria-label="Filter by status"><option value="">All statuses</option>{unique("status").map(value=><option key={value}>{value}</option>)}</select><Button variant="ghost" onClick={clearFilters}>Clear</Button><Button variant="secondary" onClick={exportLog} disabled={!filtered.length}>Export CSV</Button></div>
    <Card><CardHeader title="Recorded events" eyebrow={`${filtered.length} RESULTS · ${result?.events.length ? "CURRENT ANALYSIS" : "IN-MEMORY DEMONSTRATION DATA"}`} action={<Badge tone={result?.events.length ? "good" : "info"}>{result?.events.length ? "Analysis result" : "Not persisted"}</Badge>}/>{filtered.length ? <div className="table-wrap log-table"><table><thead><tr><th>VIDEO TIME</th><th>VIDEO FILE</th><th>TRACK ID</th><th>CONFIDENCE</th><th>FRAMES</th><th>MONITORING STATUS</th><th>VERIFICATION</th><th/></tr></thead><tbody>{filtered.map(record=><Fragment key={record.id}><tr className="clickable-row" onClick={()=>setExpanded(expanded === record.id ? null : record.id)}><td>{record.videoTime}</td><td><span className="video-file"><Icon name="video" size={15}/>{record.video}</span></td><td>{record.trackId}</td><td><span className="confidence">{(record.confidence*100).toFixed(1)}%</span></td><td>{record.frames}</td><td><Badge tone={record.status.toLowerCase().includes("persistent")?"warn":"good"}>{record.status}</Badge></td><td>{record.verification}</td><td><button type="button" className="button icon" aria-label={expanded === record.id ? "Collapse event details" : "Expand event details"} aria-expanded={expanded === record.id} onClick={event => { event.stopPropagation(); setExpanded(current => current === record.id ? null : record.id); }}><Icon name="chevron" size={16}/></button></td></tr>{expanded === record.id && <tr className="event-detail-row"><td colSpan={8}><div><strong>Event evidence</strong><span>{record.evidence ?? "No additional evidence was returned for this event."}</span><small>{new Date(record.timestamp).toLocaleString()} · {record.source === "demonstration" ? "In-memory demonstration record" : "Current analysis result"}</small></div></td></tr>}</Fragment>)}</tbody></table></div> : <div className="analysis-empty"><Icon name="search" size={25}/><strong>No events match these filters</strong><span>Clear one or more filters to view available records.</span></div>}</Card>
    <div className="log-footer"><span>Showing {filtered.length} of {records.length} events</span><span>{result?.events.length ? "Events belong to the current analysis session." : "Demonstration records are in memory and do not persist after restart."}</span></div>
  </div>;
}

function ModelInfo() {
  const tech = [["Detection model","Custom-trained YOLO11n","Supported class: drone"],["Tracking method",analysisBackend.isConfigured ? "BoT-SORT" : "Overlap + Re-ID","Estimates track continuity within a clip"],["Video processing","OpenCV","Frame extraction and annotation"],["Analysis scripts","Python","Detection, tracking, and statistics"],["Movement export","CSV","drone_movement.csv"],["Visualization","Matplotlib","Offline trajectory plots"]];
  return <div className="content">
    <div className="model-hero"><div><Badge tone="info">Prototype pipeline</Badge><div className="section-title">Dataset & Model Information</div><p>Technical configuration and transparent scope documentation for the academic prototype.</p></div><div className="model-mark">Y11<span>n</span></div></div>
    <div className="split-grid"><Card><CardHeader title="Technical stack" eyebrow="IMPLEMENTED"/><div className="tech-list">{tech.map(([a,b,c])=><div key={a}><div><span>{a}</span><strong>{b}</strong></div><p>{c}</p><Badge tone="good">Available</Badge></div>)}</div></Card><div className="right-stack"><Card><CardHeader title="Evaluation status" eyebrow="MODEL METRICS"/><div className="empty-metrics"><Icon name="database" size={24}/><strong>No aggregate evaluation metrics</strong><p>Precision, recall, and mAP should only be shown when validated evaluation results are available.</p></div></Card><Card><CardHeader title="Test coverage" eyebrow="CURRENT SCOPE"/><div className="test-stat"><strong>01</strong><span>video tested</span></div><div className="data-list"><div><span>Total frames</span><strong>301</strong></div><div><span>Lighting condition</span><strong>Daylight</strong></div><div><span>Tracked objects</span><strong>1 drone</strong></div></div></Card></div></div>
    <Card><CardHeader title="Development roadmap" eyebrow="PLANNED CAPABILITIES"/><div className="roadmap">{["Payload / attached-object detector","Multi-frame attachment verification","Restricted-zone monitoring","Persistent event database","End-to-end Python integration","Multi-video and difficult-light evaluation"].map((x,i)=><div key={x}><span>{String(i+1).padStart(2,"0")}</span><strong>{x}</strong><Badge>{i<2?"Next stage":"Planned"}</Badge></div>)}</div></Card>
  </div>;
}

function Settings({ settings, onSave }: { settings: AnalysisSettings; onSave: (settings: AnalysisSettings) => void }) {
  const [draft, setDraft] = useState(settings);
  const [saved, setSaved] = useState(false);
  const validThreshold = Number.isInteger(draft.persistenceFrames) && draft.persistenceFrames > 0;
  const save = () => {
    if (!validThreshold) return;
    onSave(draft);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  };
  const reset = () => {
    const defaults = { confidenceThreshold: .5, persistenceFrames: 30, autoExportCsv: true };
    setDraft(defaults);
    onSave(defaults);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  };
  return <div className="content"><div className="split-grid"><Card><CardHeader title="Analysis defaults" eyebrow="CONFIGURATION"/><div className="settings-list"><label><span><strong>Detection confidence threshold</strong><small>Included in backend requests when an API is configured</small></span><input type="range" min=".1" max=".95" step=".05" value={draft.confidenceThreshold} onChange={event=>setDraft({...draft,confidenceThreshold:Number(event.target.value)})}/><b>{draft.confidenceThreshold.toFixed(2)}</b></label><label><span><strong>Persistent track threshold</strong><small>Positive whole number used by the basic monitoring rule</small></span><input className={!validThreshold ? "invalid" : ""} type="number" min="1" step="1" value={draft.persistenceFrames} onChange={event=>setDraft({...draft,persistenceFrames:Number(event.target.value)})}/><b>frames</b></label>{!validThreshold && <div className="field-error">Enter a positive whole number of frames.</div>}<label><span><strong>Automatically export CSV</strong><small>Downloads movement CSV after a successful analysis</small></span><input type="checkbox" checked={draft.autoExportCsv} onChange={event=>setDraft({...draft,autoExportCsv:event.target.checked})}/></label></div><div className="settings-actions"><Button onClick={save} disabled={!validThreshold}>Apply settings</Button><Button variant="secondary" onClick={reset}>Reset defaults</Button>{saved && <span><Icon name="check" size={14}/>Settings saved for this session</span>}</div></Card><Card><CardHeader title="Prototype notice" eyebrow="SYSTEM"/><div className="limitation large"><Icon name="alert" size={20}/><div><strong>Academic demonstration only</strong><span>Settings change frontend configuration and are passed to analysis requests only when a compatible API is configured.</span></div></div><div className="data-list"><div><span>Application version</span><strong>0.8.2 prototype</strong></div><div><span>Processing mode</span><strong>Prerecorded video</strong></div><div><span>Analysis API</span><strong>{analysisBackend.isConfigured ? "Configured" : "Not connected"}</strong></div><div><span>Database</span><strong>Not connected</strong></div></div></Card></div></div>;
}

function App() {
  const [page, setPage] = useState<Page>("Overview");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [selectedVideo, setSelectedVideo] = useState<SelectedVideo | null>(null);
  const [analysisStatus, setAnalysisStatus] = useState<AnalysisStatus>("idle");
  const activeAnalysis = useRef<AbortController | null>(null);
  const retryUpload = useRef<AnalysisBusyError["upload"] | undefined>(undefined);
  const [analysisStage, setAnalysisStage] = useState<AnalysisStage>("uploading");
  const [requestError, setRequestError] = useState<string | null>(null);
  const [links, setLinks] = useState<Links>(() => new Map());
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [settings, setSettings] = useState<AnalysisSettings>({ confidenceThreshold: .5, persistenceFrames: 30, autoExportCsv: true });
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      return window.localStorage.getItem("hawkeye-theme") === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem("hawkeye-theme", theme);
    } catch {
      // Theme still works for the current session when storage is unavailable.
    }
  }, [theme]);
  const selectedPreviewUrl = selectedVideo?.previewUrl;
  useEffect(() => () => {
    if (selectedPreviewUrl) URL.revokeObjectURL(selectedPreviewUrl);
  }, [selectedPreviewUrl]);

  const selectVideo = (file: File) => {
    activeAnalysis.current?.abort();
    activeAnalysis.current = null;
    retryUpload.current = undefined;
    setRequestError(null);
    const previewUrl = URL.createObjectURL(file);
    setSelectedVideo({ file, previewUrl });
    setLinks(new Map());
    setAnalysisResult(null);
    setAnalysisStatus("ready");
  };
  const resetVideo = () => {
    activeAnalysis.current?.abort();
    activeAnalysis.current = null;
    retryUpload.current = undefined;
    setRequestError(null);
    setSelectedVideo(null);
    setLinks(new Map());
    setAnalysisResult(null);
    setAnalysisStatus("idle");
  };

  const [progress, setProgress] = useState(0);
  useEffect(() => () => {
    for (const url of [analysisResult?.annotatedVideoUrl,analysisResult?.movementCsvUrl])
      if (url?.startsWith("blob:")) URL.revokeObjectURL(url);
  }, [analysisResult]);
  const runAnalysis = async () => {
    setProgress(0);
    if (!selectedVideo || activeAnalysis.current) return;
    const controller = new AbortController();
    activeAnalysis.current = controller;
    setRequestError(null);
    setAnalysisStage("uploading");
    setAnalysisStatus("processing");
    setLinks(new Map());
    setAnalysisResult(null);
    const previousUpload = retryUpload.current;
    retryUpload.current = undefined;
    try {
      const result = await analysisBackend.submit({
        video: selectedVideo.file,
        settings,
        signal: controller.signal,
        previousUpload,
        onProgress: value => { if (!controller.signal.aborted) setProgress(value); },
        onStage: stage => { if (!controller.signal.aborted) setAnalysisStage(stage); },
      });
      if (controller.signal.aborted) return;
      const ids = new Set(result.tracks.map(track => track.id));
      const automatic: Links = new Map();
      for (const [raw, prior] of Object.entries(result.reidLinks ?? {})) {
        if (ids.has(raw) && ids.has(String(prior))) automatic.set(raw, String(prior));
      }
      setLinks(automatic);
      setAnalysisResult(result);
      setAnalysisStatus("completed");
      if (settings.autoExportCsv && result.movementCsvUrl) {
        const link = document.createElement("a");
        link.href = result.movementCsvUrl;
        link.download = "drone_movement.csv";
        link.click();
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof AnalysisBusyError) retryUpload.current = error.upload;
      setAnalysisStatus("error");
      setRequestError(error instanceof Error ? error.message : "Analysis failed.");
    } finally {
      if (activeAnalysis.current === controller) activeAnalysis.current = null;
    }
  };
  const navigate = (nextPage: Page) => {
    setPage(nextPage);
    setMobileNavOpen(false);
  };
  const content = page === "Overview" ? <Overview openPage={navigate} video={selectedVideo} status={analysisStatus} result={analysisResult}/> : page === "Video Analysis" ? <VideoAnalysis progress={progress} video={selectedVideo} status={analysisStatus} result={analysisResult} settings={settings} onSelectVideo={selectVideo} onReset={resetVideo} onRun={runAnalysis} stage={analysisStage} requestError={requestError} onDuration={duration => {
    if (Number.isFinite(duration)) setSelectedVideo(current => current && { ...current, duration });
  }}/> : page === "Tracking & Trajectory" ? <Trajectory result={analysisResult} links={links} setLinks={setLinks}/> : page === "Payload Assessment" ? <><Parcel src={selectedVideo?.previewUrl} choose={() => navigate("Video Analysis")}/>{analysisResult?.assessment && <TrackSummary result={analysisResult}/>}</> : page === "Event Logs" ? <Logs result={analysisResult}/> : page === "Dataset & Model" ? <ModelInfo/> : <Settings settings={settings} onSave={setSettings}/>;
  return <div className="app"><Sidebar active={page} setActive={navigate} open={mobileNavOpen}/>{mobileNavOpen && <button className="mobile-scrim" onClick={() => setMobileNavOpen(false)} aria-label="Close navigation"/>}<main><Header page={page} theme={theme} setTheme={setTheme} video={selectedVideo} status={analysisStatus} onMenu={() => setMobileNavOpen(true)}/><div key={page} className="page-transition">{content}</div></main></div>;
}

export default App;
