import { report } from "./report";
import PathReview, { frameAt, Timeline } from "./Review";
import Blueprint from "./Blueprint";
import ManualReview, {type ReviewProps} from "./ManualReview";
import { Account, History, useHistory, localOnly, type Entry } from "./history";
import { gsap } from "gsap";
import Results from "./Results";
import Intro from "./Intro";
import { reviewGroups, possibleReturns, type Links } from "./returnReview";
import PayloadEvidence from "./PayloadEvidence";
import Parcel from "./Parcel";
import { useLayoutEffect, Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  analysisBackend,
  AnalysisBusyError,
  type AnalysisStage,
  type AnalysisEvent,
  type AnalysisResult,
  type AnalysisSettings,
  type DetectionPoint,
} from "./services/analysis";

export type Page =
  | "Overview"
  | "Video Analysis"
  | "Tracking & Trajectory"
  | "Payload Assessment"
  | "Event Logs"
  | "Dataset & Model"
  | "Settings";

type IconName =
  | "frames"
  | "arrow"
  | "pulse"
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
  frames: <><rect x="6" y="6" width="12" height="12" rx="2"/><path d="M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5"/></>,
  pulse: <path d="M2 12h5l3-9 4 18 3-9h5"/>,
  arrow: <path d="M4 12h16m-7-7 7 7-7 7"/>,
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
  upload: <path d="M12 15V3M7 8l5-5 5 5M3 14v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5"/>,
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

const shortLabels: Partial<Record<Page, string>> = {
  "Event Logs":"History", "Dataset & Model":"Model",
  "Tracking & Trajectory": "Tracking",
  "Payload Assessment": "Payload",
};

function WorkspaceNav({page, navigate}: {page: Page; navigate: (page: Page) => void}) {
  const bar = useRef<HTMLElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const initial = useRef(true);
  useLayoutEffect(() => {
    const nav = bar.current!;
    const indicator = line.current!;
    const button = nav.querySelector<HTMLButtonElement>('[aria-current="page"]')!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const place = (animate: boolean) => {
      const target = { x: button.offsetLeft, width: button.offsetWidth };
      if (!animate || reduce.matches) gsap.set(indicator, target);
      else gsap.to(indicator, { ...target, duration: .36, ease:"power3.out", overwrite:true });
    };
    place(!initial.current);
    initial.current = false;
    if (button.offsetLeft < nav.scrollLeft || button.offsetLeft + button.offsetWidth > nav.scrollLeft + nav.clientWidth)
      nav.scrollTo({left: button.offsetLeft - (nav.clientWidth-button.offsetWidth)/2, behavior:reduce.matches ? "instant" : "smooth"});
    let oldWidth = nav.scrollWidth;
    const observer = new ResizeObserver(()=>{
      if (oldWidth !== nav.scrollWidth || !gsap.isTweening(indicator)) place(false);
      oldWidth = nav.scrollWidth;
    });
    observer.observe(nav);
    for (const item of nav.querySelectorAll("button")) observer.observe(item);
    return () => { observer.disconnect(); gsap.killTweensOf(indicator) };
  },[page]);

  return <nav ref={bar} aria-label="Workspace navigation">
        {nav.map(item =>
          <button key={item.name} className="nav-item" aria-label={item.name==="Event Logs"?"History & Event Logs":item.name}
            aria-current={page === item.name ? "page" : undefined}
            onClick={()=>navigate(item.name)}>
            <Icon name={item.icon} size={17}/>
            <span>{shortLabels[item.name] ?? item.name}</span>
          </button>
        )}
        <span ref={line} className="active-line" aria-hidden="true"/>
      </nav>;
}

function Header({page, navigate, theme, setTheme, results}: {
  results?:()=>void;
  page: Page; navigate: (page: Page) => void; theme: Theme; setTheme: (theme: Theme) => void;
}) {
  const switchLabel = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
  const hasCarousel = page === "Video Analysis" && !!results;
  return <header className={hasCarousel ? "workspace-header results-header" : "workspace-header"}>
    <div className="wrap header-row">
      <button className="brand" onClick={()=>navigate("Overview")} aria-label="Hawkeye home">
        <img src="/favicon.svg" width="42" height="35" alt=""/>Hawkeye
      </button>
      {!hasCarousel && <WorkspaceNav page={page} navigate={navigate}/>}
      <div className="header-actions">
        {hasCarousel && <button className="theme-toggle" onClick={()=>navigate("Settings")} aria-label="Settings" title="Settings">
          <Icon name="settings" size={19}/>
        </button>}
        <button className="theme-toggle" onClick={()=>setTheme(theme === "dark" ? "light" : "dark")}
        aria-label={switchLabel} title={switchLabel}><Icon name={theme === "dark" ? "sun" : "moon"} size={19}/></button>
        <button className="ink-pill header-cta" onClick={results ?? (()=>navigate(page==="Video Analysis" ? "Event Logs" : "Video Analysis"))}>{page==="Video Analysis" ? results ? "Jump to video" : "View history" : results ? "View results" : "Open workspace"} <span aria-hidden="true"><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 16 16 4M4 4h12v12"/></svg></span></button>
      </div>
    </div>
  </header>;
}

function usePageMotion(page: Page) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const element = ref.current!;
    const motion = gsap.matchMedia();
    motion.add("(prefers-reduced-motion: no-preference)",()=>{
      if (page === "Overview" && element.querySelector(".hero")) {
        gsap.timeline({defaults:{ease:"power3.out",clearProps:"transform,opacity"}})
          .from(".hero-copy > *", { y:18, opacity:0, stagger:.07, duration:.62 })
          .from(".flight-scene", { y:-20, opacity:0, duration:.85 },.04)
          .from(element.querySelectorAll(".tool, .metric"), {y:12, opacity:0, duration:.45, stagger:.05},.22);
      } else {
        gsap.from(element,{y:10,opacity:.25,duration:.34,ease:"power2.out",clearProps:"opacity,transform"});
      }
    },element);
    return () => motion.revert();
  },[page]);
  return ref;
}

function Metric({ label, value, icon }: { label:string; value:string; icon:IconName }) {
  return <div className="metric">
    <div className="metric-icon"><Icon name={icon} size={22}/></div>
    <div><span>{label}</span><strong>{value}</strong></div>
  </div>;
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
      </g> : null}
    </svg>
    <div className="x-label">X position (px) · image-space coordinates</div>
  </div>;
}

function Overview({ openPage, video, status, result, runs }: { runs:Entry[];
  openPage: (p: Page) => void; video: SelectedVideo | null;
  status: AnalysisStatus; result: AnalysisResult | null;
}) {
  const track = result?.tracks[0];
  const count=track?.detections.length ?? 0;
  const openVideo=()=>openPage("Video Analysis");
  const openTracking=()=>openPage("Tracking & Trajectory");
  const idle=!video && !result;
  const items=idle ? runs.map(r=>r.result) : result?[result]:[];
  const tracks=items.flatMap(r=>r.tracks);
  const points=tracks.flatMap(t=>t.detections);
  const confidence=points.length?points.reduce((sum,p)=>sum+p.confidence,0)/points.length:null;
  const events=items.flatMap(r=>r.events.map(e=>({...e,id:r.processedAt+e.id})));
  const state=idle ? runs.length?"Saved analyses":"Awaiting analysis" : result?"Completed":status==="processing"?"Processing":status==="error"?"Analysis failed":"Ready to analyze";
  const title=result?.annotatedVideoUrl?"Annotated result":video?"Source video":"Flight trajectory";
  const tools = [
    ["detect","Video analysis","Detect drones in a recording.","Video Analysis"],
    ["route","Flight paths","Explore movement frame by frame.","Tracking & Trajectory"],
    ["box","Payload review","Inspect possible attachments.","Payload Assessment"]
  ] as const;
  return <>
    {idle && <Intro analyze={openVideo} history={()=>openPage("Event Logs")} tracking={openTracking} model={()=>openPage("Dataset & Model")}/>}
    <div className="wrap content overview">
      {idle && <section className="tools">
        <div className="toolhead"><h2>Workspace</h2><span><Icon name="shield" size={15}/>{analysisBackend.isConfigured?"API processing":"On-device processing"}</span></div>
        <div className="toolgrid">
          {tools.map(([kind,label,detail,to])=><button className="tool" key={kind} onClick={()=>openPage(to)}>
            <span><b>{label}<Icon name="arrow" size={17}/></b><small>{detail}</small></span>
            <Blueprint kind={kind}/>
          </button>)}
        </div>
      </section>}
      {(!idle||runs.length>0) && <>
      {!idle && <div className="hero-actions"><Button icon="video" onClick={openVideo}>Open video analysis</Button><Button variant="secondary" onClick={()=>openPage("Event Logs")}>View history</Button></div>}
      <div className="overview-heading">
        <div><h2>Analysis overview</h2>
          <Badge tone={result ? "good" : status === "error" ? "danger" : "neutral"}>{state}</Badge>
        </div>
        {!idle && <span className="source-name"><Icon name="file" size={15}/>{result?.videoName ?? video?.file.name}</span>}
      </div>
      <div className="metrics-grid">
        <Metric label="Videos processed" icon="video" value={String(items.length)}/>
        <Metric label="Detected tracks" icon="target" value={String(tracks.length)}/>
        <Metric label="Frames processed" icon="frames" value={String(items.reduce((n,r)=>n+r.frameCount,0))}/>
        <Metric label="Mean confidence" icon="pulse" value={confidence===null ? "—" : (confidence*100).toFixed(1)+"%"}/>
      </div>
      {!idle && <div className="overview-grid">
        <Card className="overview-track">
          <CardHeader title={title} action={track
            ? <Button variant="ghost" onClick={openTracking}>View tracking data <Icon name="arrow"/></Button>
            : <Button variant="ghost" onClick={openVideo}>Open analysis <Icon name="arrow"/></Button>}/>
          {!video && !result?.annotatedVideoUrl ? track?.detections.length ? <TrajectoryChart points={track.detections}/> : <div className="compact-empty">{result?"No track data":"Open a saved analysis or analyze a video to see a flight path."}</div> :
            <video src={result?.annotatedVideoUrl ?? video?.previewUrl} controls playsInline preload="metadata"
              aria-label={result?.annotatedVideoUrl ? "Annotated analysis result" : "Selected source video"}/>}
          <div className="track-caption">
            <span><Icon name="route" size={16}/>{track ? "Track "+track.id : state}</span>
            {track && <span>{count} detected frames</span>}
          </div>
        </Card>
        <Card className="events-card">
          <CardHeader title="Recent events" action={<Button variant="ghost" onClick={()=>openPage("Event Logs")}>View all <Icon name="arrow"/></Button>}/>
          {events.length ? <div className="event-list">
            {events.slice(0,4).map(event => <details key={event.id}>
              <summary>
                <span className="event-icon"><Icon name={event.status.toLowerCase().includes("persistent") ? "clock" : "target"} size={17}/></span>
                <span><strong>{event.status}</strong><small>{event.trackId} · Frame {event.frames}</small></span>
                <time>{event.videoTime}</time><Icon name="chevron" size={15}/>
              </summary>
              <div>{event.evidence ?? "No additional evidence."} Confidence {(event.confidence*100).toFixed(1)}% · {event.verification}</div>
            </details>)}
          </div> : <div className="compact-empty"><Icon name="list" size={24}/><strong>No events yet</strong><span>{result ? "No events were returned for this clip." : "Events will appear here after analysis."}</span></div>}
        </Card>
        <Card>
          <CardHeader title="Track summary" action={<Badge>{state}</Badge>}/>
          <div className="data-list">
            <div><span>First track in clip</span><strong>{track ? "Track "+track.id : "—"}</strong></div>
            <div><span>Monitoring rule</span><strong>{result?.assessment?.status ?? "Not assessed"}</strong></div>
          </div>
          <p className="muted">Persistence measures how long a track stays visible. It cannot establish intent, danger, or payload presence.</p>
        </Card>
        <Card>
          <CardHeader title="Processing pipeline"/>
          <div className="data-list">
            <div><span>Detection model</span><strong>{result?.usedDistantModel ? "YOLO11n + Distant v1" : "Custom YOLO11n"}</strong></div>
            <div><span>Object tracking</span><strong>{analysisBackend.isConfigured ? "BoT-SORT" : "Motion + Re-ID"}</strong></div>
            <div><span>Processing</span><strong>{analysisBackend.label}</strong></div>
            <div><span>Payload analysis</span><strong>Controlled comparison</strong></div>
          </div>
        </Card>
      </div>}
      </>}
    </div>
  </>;
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function VideoAnalysis({ marks, saveMarks, progress, video, status, result, settings, onSelectVideo, onReset, onRun, stage, requestError, onDuration }: ReviewProps & { video: SelectedVideo | null; status: AnalysisStatus; result: AnalysisResult | null; settings: AnalysisSettings; onSelectVideo: (file: File) => void; onReset: () => void; onRun: () => void; progress: number; stage: AnalysisStage; requestError: string | null; onDuration: (duration: number) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const processing = status === "processing";
  const [failedPreview, setFailedPreview] = useState<string | null>(null);
  const annotatedUrl = result?.annotatedVideoUrl;
  const [sourceForResult, setSourceForResult] = useState<string | null>(null);
  const showingAnnotated = Boolean(annotatedUrl && sourceForResult !== annotatedUrl);
  const previewSource = showingAnnotated ? annotatedUrl : video?.previewUrl;
  const stageLabel = !analysisBackend.isConfigured ? { uploading: "Loading drone model", processing: "Analyzing on device · "+progress+"%", loading: "Preparing results" }[stage] : { uploading: "Uploading video", processing: "Analyzing video", loading: "Loading results" }[stage];
  const [folded,fold]=useState(false);
  const [dragging,setDragging]=useState(false);
  const [choice,setChoice]=useState("");
  const [frame,setFrame]=useState(0);
  const resume=useRef(0);
  useEffect(()=>{setChoice("");setFrame(0);resume.current=0},[result,video?.previewUrl]);
  const visible=useMemo(()=>{
    const frames=new Map<number,string[]>();
    for(const t of result?.tracks??[])for(const p of t.detections){
      const ids=frames.get(p.frame)??[];
      ids.push(t.id);
      frames.set(p.frame,ids);
    }
    return frames;
  },[result]);
  const motionByFrame=useMemo(()=>new Map(result?.motionEstimates?.map(p=>[p.frame,p.id])),[result]);
  const motionId=motionByFrame.get(frame);
  const ids=visible.get(frame)??[];
  const rawIds=useMemo(()=>new Map(result?.tracks.map(t=>[t.id,t.rawId??t.id])),[result]);
  const trackLabel=(id:string)=>result?.reidLinks?.[id]
    ? "ID "+result.reidLinks[id]+" (estimated, raw "+rawIds.get(id)+")" : "ID "+id;
  const track = result?.tracks.find(t=>t.id===choice)??result?.tracks[0];
  const event=result?.events.find(e=>e.segmentId ? e.segmentId===track?.id : e.trackId==="Track "+track?.id);
  const assessment=track===result?.tracks[0]?result?.assessment:event&&result?{
    status:event.status,detectedFrames:event.frames,thresholdFrames:result.analysisOptions.persistenceFrames,
    explanation:undefined
  }:undefined;
  function playbackTime(seconds:number){
    resume.current=seconds;
    if(result)setFrame(frameAt(result,seconds));
  }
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
    {!video && !result ? <div className="import-grid">
      <div className={"dropzone"+(dragging?" dragging":"")}
        onDragOver={event=>{event.preventDefault();setDragging(true)}}
        onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setDragging(false)}}
        onDrop={event=>{event.preventDefault();setDragging(false);handleFile(event.dataTransfer.files[0])}}>
        <div className="viewfinder" aria-hidden="true"><i/><i/><i/><i/></div>
        <Blueprint kind="detect"/>
        <h2>Choose a prerecorded video</h2>
        <p>Drag and drop a clip here or browse your files.</p>
        <Button icon="upload" onClick={()=>inputRef.current?.click()}>Select video</Button>
        <small>MP4, MOV, AVI, MKV or WebM · Up to 500 MB</small>
      </div>
      <section className="card setup">
        <div className="eyebrow"><Icon name="settings" size={14}/> Analysis settings</div>
        <h2>Ready to analyze</h2>
        <p>{analysisBackend.isConfigured?"Your recording will be sent to the configured analysis server.":"Your video stays in this browser. Keep this tab open during analysis."}</p>
        <div className="data-list">
          <div><span>Processing</span><strong>{analysisBackend.isConfigured?"Server":"On device"}</strong></div>
          <div><span>Model</span><strong>YOLO11n</strong></div>
          <div><span>Min. confidence</span><strong>{Math.round(settings.confidenceThreshold*100)}%</strong></div>
          <div><span>Persistence</span><strong>{settings.persistenceFrames} frames</strong></div>
        </div>
        <Button icon="play" disabled>Start analysis</Button>
      </section>
    </div> : <div className="workflow">
      <div className="clip-name"><Icon name="file"/><strong>{video?.file.name??result?.videoName}</strong>
        {video&&<small>{formatFileSize(video.file.size)}{video.duration ? ` · ${video.duration.toFixed(1)} s` : ""}</small>}</div>
      <Button variant="secondary" icon="upload" disabled={processing} onClick={()=>inputRef.current?.click()}>Select another</Button>
      <Button variant="ghost" onClick={reset}>Reset</Button>
      {video&&<Button icon="play" onClick={()=>{setMessage(null);onRun()}} disabled={processing}>{processing?"Processing…":"Start analysis"}</Button>}
    </div>}
    {(message || requestError) && <div className="notice error-notice" role="alert"><Icon name="alert" size={16}/><span>{message || requestError}</span></div>}
    {processing && <div className="progress indeterminate" role="status" aria-live="polite"><div><span className="processing-label"><i className="processing-dot"/>{stageLabel}</span></div><i><span style={progress>0?{width:progress+"%",animation:"none"}:undefined}/></i></div>}
    {(result||video)&&<>
    <div className={"analysis-layout"+(folded?" folded":"")}>
      <Card className="analysis-video">
        <CardHeader title={showingAnnotated ? "Annotated result" : "Source video"} action={<div className="trajectory-actions"><button className="button ghost" aria-expanded={!folded} onClick={()=>fold(!folded)}>{folded?"Show details":"Hide details"}</button><Badge tone={result ? "good" : video ? "warn" : "neutral"}>{result ? "Processed" : video ? "Not analyzed" : "Empty"}</Badge></div>}/>
        {previewSource ? <div className={"source-video-wrap"+(processing?" scanning":"")}>
            {failedPreview === previewSource
              ? <div><p role="status">This browser could not play the video. {showingAnnotated ? "Download it to open in a media player." : result ? "Try the annotated result to view the processed clip." : "You can still submit it for analysis."}</p><Button variant="secondary" onClick={() => setFailedPreview(null)}>Retry playback</Button></div>
              : <Playback marks={marks} saveMarks={showingAnnotated?undefined:saveMarks} key={previewSource} className="source-video"
                  frame={frame} result={result} onFrameTime={playbackTime} resumeAt={resume.current} src={previewSource} controls playsInline preload="metadata"
                  aria-label={showingAnnotated ? "Annotated analysis video" : "Selected source video"}
                  onError={() => setFailedPreview(previewSource)}
                  onDuration={showingAnnotated ? undefined : onDuration}/>}
            {annotatedUrl && video && <Button variant="secondary" onClick={() => setSourceForResult(showingAnnotated ? annotatedUrl : null)}>
              {showingAnnotated ? "Show source video" : "Show annotated result"}
            </Button>}
            {result && <Button variant="secondary" onClick={()=>report(result)}>Download PDF</Button>}
            {annotatedUrl && <a href={annotatedUrl.startsWith("blob:") ? annotatedUrl : `${annotatedUrl}?download=true`} download={annotatedUrl.startsWith("blob:") ? "hawkeye.webm" : true}>Download annotated video</a>}
          </div> : <div className="analysis-empty"><Icon name="video" size={28}/><strong>Results only</strong><span>The video was not saved with this analysis.</span></div>}
      </Card>
      <div className="right-stack" hidden={folded}>
        <Card><CardHeader title="Detection result" eyebrow={track ? "FULL CLIP · "+trackLabel(track.id) : "NO CONFIRMED TRACK"}/>
          {result && <div className="track-controls">
            {!!result.tracks.length && <label>Summarize raw track
              <select value={track?.id} onChange={e=>setChoice(e.target.value)}>
                {result.tracks.map(t=><option key={t.id} value={t.id}>{trackLabel(t.id)} · {t.detections.length} frames</option>)}
              </select>
            </label>}
            {(result.frameTimes||result.fps) && <span>Frame {frame} · {motionId?"ID "+motionId+" · motion estimate":ids.length?ids.map(trackLabel).join(", "):"No confirmed boxes"}</span>}
            {!!result.motionEstimates?.length && <small>Amber boxes mark {result.motionEstimates.length} motion estimates supported by nearby detections. Estimates have no confidence score and are excluded from detection statistics.</small>}
            {result.auditCsvUrl && <><a href={result.auditCsvUrl.startsWith("blob:")?result.auditCsvUrl:result.auditCsvUrl+"?download=true"} download="hawkeye-frame-audit.csv">Download frame audit CSV</a>
</>}
          </div>}{track && lastDetection ? <><div className="detection-score"><meter max={1} value={meanConfidence??0} aria-label="Mean detection confidence"/><div><span>MEAN CONFIDENCE</span><strong>{((meanConfidence ?? 0) * 100).toFixed(1)}%</strong></div></div><div className="data-list"><div><span>Last centre coordinate</span><strong>{lastDetection.x.toFixed(0)} × {lastDetection.y.toFixed(0)} px</strong></div><div><span>Frame range</span><strong>{track.detections[0]?.frame ?? "—"}–{lastDetection.frame}</strong></div><div><span>Detection count</span><strong>{track.detections.length}</strong></div><div><span>Track ID</span><strong>{result?.reidLinks?.[track.id]??track.id}</strong></div></div></> : <div className="compact-empty"><Icon name="target" size={22}/><strong>{result?"No AI detections":"No detection result"}</strong><span>{result?"No track passed the confidence and consistency checks. A drone may still be visible.":"Results appear only after Hawkeye processes a video."}</span></div>}</Card>
        <Card><CardHeader title="Analysis configuration" eyebrow="PIPELINE"/><div className="data-list"><div><span>Detection model</span><strong>{result?.usedDistantModel ? "YOLO11n + Distant v1" : "Custom YOLO11n"}</strong></div><div><span>Tracking method</span><strong>{analysisBackend.isConfigured ? "BoT-SORT" : "Motion + Re-ID"}</strong></div><div><span>Confidence threshold</span><strong>{(result?.analysisOptions ?? settings).confidenceThreshold.toFixed(2)}</strong></div><div><span>Persistence threshold</span><strong>{(result?.analysisOptions ?? settings).persistenceFrames} frames</strong></div></div></Card>
      </div>
    </div>
    {!!Object.keys(result?.reidLinks??{}).length && result?.reidLinks && <div className="notice">Automatic Re-ID · {Object.keys(result.reidLinks).length} estimated links. Review in Tracking &amp; Trajectory. Track statistics use raw IDs.</div>}
    {assessment ? <Card className="assessment"><CardHeader title={assessment.status} eyebrow={"PERSISTENCE · RAW TRACK "+track?.id} action={<Badge tone="warn">Monitoring rule</Badge>}/><p className="muted">{assessment.explanation ?? `The track was detected in ${assessment.detectedFrames} frames against a threshold of ${assessment.thresholdFrames}.`}</p><div className="limitation"><Icon name="info" size={17}/><div><strong>Not a threat assessment</strong><span>Persistence does not establish payload presence, malicious intent, or danger.</span></div></div></Card> : <div className="empty-strip"><Icon name="info" size={17}/><span>No assessment is available until an analysis completes successfully.</span></div>}
    </>}
  </div>;
}

function Trajectory({ result, links, setLinks, src, openVideo }: {
  src?:string;openVideo:()=>void;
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
  if(!track) return <section className="card compact-empty"><strong>{result?"No tracks detected":"No analysis selected"}</strong>Analyze a video or open a saved run from History.<Button onClick={openVideo} icon="upload">Analyze video</Button></section>;
  return <div className="content">
    <div className="section-lead"><div><Badge tone="good">Analysis result</Badge><div className="section-title">Track {track.id}</div><p>Coordinate data from {result?.videoName}.</p></div><div className="trajectory-actions">{groups.length > 1 && <select value={track?.id} onChange={event => {setSelectedTrackId(event.target.value); setCandidate(""); setHighlightFrame(null)}} aria-label="Select track">{groups.map(item => <option key={item.id} value={item.id}>Track {item.id}</option>)}</select>}<div className="view-switch"><button className={view === "trajectory" ? "active" : ""} onClick={() => setView("trajectory")}>Trajectory</button><button className={view === "detections" ? "active" : ""} onClick={() => setView("detections")}>Frame detections</button></div></div></div>
    {result && view==="trajectory" && <PathReview src={src} result={result} selected={track.id} groups={groups} onSelect={id=>{setSelectedTrackId(id);setCandidate("");setHighlightFrame(null)}}/>}
    {track && points.length > 0 && <Card>
      <CardHeader title="Return review" eyebrow={`REVIEW ID ${track.id} · RAW TRACKS ${track.parts.map(p => p.rawId??p.id).join(", ")}`}/>
      {track.parts.some(part => String(result?.reidLinks?.[part.id]) === track.id) &&
        <p role="status">Automatic Re-ID · Estimated from appearance or motion. Separate linked tracks to undo in this view. The annotated video retains the original estimate.</p>}
      <p>Last seen at frame {points.at(-1)?.frame}. Compare the video before linking a later track. Similar size and position cannot prove identity. Review links belong to this analysis.</p>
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
    <div className="data-summary"><div><span>Detected frames</span><strong>{track ? points.length : "—"}</strong><small>{track ? `${points[0]?.frame ?? "—"}–${points.at(-1)?.frame ?? "—"}` : "—"}</small></div><div><span>Mean confidence</span><strong>{meanConfidence !== null ? `${(meanConfidence * 100).toFixed(1)}%` : "—"}</strong><small>{track ? "Calculated from detections" : "—"}</small></div><div><span>Average movement</span><strong>{averageMovement !== null ? `${averageMovement.toFixed(2)} px` : "—"}</strong><small>{track ? "Calculated per frame" : "—"}</small></div><div><span>Median movement</span><strong>{medianMovement !== null ? `${medianMovement.toFixed(2)} px` : "—"}</strong><small>{track ? "Calculated per frame" : "—"}</small></div><div><span>Maximum displacement</span><strong>{maximumMovement !== null ? `${maximumMovement.toFixed(2)} px` : "—"}</strong><small>{track ? "Calculated frame-to-frame" : "—"}</small></div></div>
    {view === "trajectory" ? <>
      <Card><CardHeader title="Large movement review" eyebrow="CALCULATED DISPLACEMENTS" action={track ? <Badge tone="warn">{largeMovements.length} observations</Badge> : <Badge>Unavailable</Badge>}/>{track && largeMovements.length ? <div className="review-list">{largeMovements.map((movement,i)=><div key={`${movement.from}-${movement.to}`}><div className="event-index">{String(i+1).padStart(2,"0")}</div><div><strong>Frame {movement.from} → {movement.to}</strong><span>Calculated from centre coordinates</span></div><b>{movement.distance.toFixed(2)} px</b><Button variant="ghost" onClick={() => { setHighlightFrame(movement.to); setView("detections"); }}>Review frame <Icon name="chevron" size={14}/></Button></div>)}</div> : <div className="compact-empty"><Icon name="info" size={22}/><strong>No frame-level movement observations</strong><span>Connect a valid movement result to calculate and review displacement rows.</span></div>}</Card>
    </> : <Card><CardHeader title="Frame-by-frame detections" eyebrow={track ? `TRACK ${track.id}` : "NO RESULT LOADED"} action={<div className="table-actions"><Button variant="secondary" onClick={exportCsv} disabled={!points.length}>Download CSV</Button></div>}/>{track && points.length ? <div className="table-wrap"><table><thead><tr><th>FRAME</th><th>RAW ID</th><th>CENTRE X</th><th>CENTRE Y</th><th>BOX WIDTH</th><th>BOX HEIGHT</th><th>CONFIDENCE</th></tr></thead><tbody>{points.map(point => <tr key={point.frame} className={highlightFrame === point.frame ? "highlight-row" : ""}><td>{point.frame}</td><td>{point.rawId}</td><td>{point.x.toFixed(1)} px</td><td>{point.y.toFixed(1)} px</td><td>{point.width?.toFixed(1) ?? "—"}</td><td>{point.height?.toFixed(1) ?? "—"}</td><td><span className="confidence">{(point.confidence * 100).toFixed(1)}%</span></td></tr>)}</tbody></table></div> : <div className="analysis-empty"><Icon name="list" size={25}/><strong>No frame detections available</strong><span>Run an analysis that returns movement coordinates to populate this table.</span></div>}</Card>}
  </div>;
}

function TrackSummary({ result }: { result: AnalysisResult | null }) {
  return <div className="content">
    {result?.assessment && <Card className="assessment-result"><CardHeader title={result.assessment.status} eyebrow="BASIC TRACK-PERSISTENCE RESULT" action={<Badge tone="warn">Not a threat score</Badge>}/><div className="data-list"><div><span>Detected frames</span><strong>{result.assessment.detectedFrames}</strong></div><div><span>Persistence threshold</span><strong>{result.assessment.thresholdFrames} frames</strong></div><div><span>Rule result</span><strong>{result.assessment.persistent ? "Persistent track" : "Below threshold"}</strong></div></div><div className="limitation"><Icon name="info" size={17}/><div><strong>Limited monitoring rule</strong><span>This result does not indicate a payload, attachment, threat, or intent.</span></div></div></Card>}
  </div>;
}

function Playback({ frame, result, marks, saveMarks, onDuration, onFrameTime, resumeAt, ...props }: ReviewProps & React.VideoHTMLAttributes<HTMLVideoElement> & { frame:number; result:AnalysisResult|null; onDuration?: (seconds: number) => void; onFrameTime:(seconds:number)=>void; resumeAt:number }) {
  const ref = useRef<HTMLVideoElement>(null);
  const update=useRef(onFrameTime);
  update.current=onFrameTime;
  useEffect(()=>{
    const video=ref.current;
    if(!video?.requestVideoFrameCallback)return;
    let token:number;
    const tick:VideoFrameRequestCallback=(_,meta)=>{
      update.current(meta.mediaTime);
      token=video.requestVideoFrameCallback(tick);
    };
    token=video.requestVideoFrameCallback(tick);
    return ()=>video.cancelVideoFrameCallback(token);
  },[]);
  const [rate, setRate] = useState(1);
  const [resolution, setResolution] = useState("");
  return <>
    <video {...props} ref={ref} onSeeked={e=>onFrameTime(e.currentTarget.currentTime)}
      onTimeUpdate={e=>{if(!("requestVideoFrameCallback" in HTMLVideoElement.prototype))onFrameTime(e.currentTarget.currentTime)}}
      onLoadedMetadata={({ currentTarget: v }) => {
      if(resumeAt>0)v.currentTime=resumeAt;
      if (v.videoWidth) setResolution(v.videoWidth + " × " + v.videoHeight);
      onDuration?.(v.duration);
    }} onRateChange={event => setRate(event.currentTarget.playbackRate)} />
    {result && <Timeline result={result} video={ref} frame={frame}/>}
    <label>Playback speed <select value={rate} onChange={event => {
      if (ref.current) ref.current.playbackRate = Number(event.target.value);
    }}>
      {[0.25, 0.5, 1, 1.5, 2].map(n => <option key={n} value={n}>{n}×</option>)}
    </select></label> {resolution}
    <ManualReview video={ref} marks={marks} saveMarks={saveMarks}/>
  </>;
}

function Logs({ records }: { records:AnalysisEvent[] }) {
  const [query, setQuery] = useState("");
  const [videoFilter, setVideoFilter] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [trackFilter, setTrackFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const filtered = useMemo(() => records.filter(record => {
    const searchable = Object.values(record).join(" ").toLowerCase();
    return searchable.includes(query.toLowerCase())
      && (!videoFilter || record.video === videoFilter)
      && (!dateFilter || new Date(record.timestamp).toLocaleDateString("sv-SE") === dateFilter)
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
    <Card><CardHeader title="Recorded events" eyebrow={`${filtered.length} SAVED EVENTS`}/>{filtered.length ? <div className="table-wrap log-table"><table><thead><tr><th>VIDEO TIME</th><th>VIDEO FILE</th><th>TRACK ID</th><th>CONFIDENCE</th><th>FRAMES</th><th>MONITORING STATUS</th><th>VERIFICATION</th><th/></tr></thead><tbody>{filtered.map(record=><Fragment key={record.id}><tr className="clickable-row" onClick={()=>setExpanded(expanded === record.id ? null : record.id)}><td>{record.videoTime}</td><td><span className="video-file"><Icon name="video" size={15}/>{record.video}</span></td><td>{record.trackId}</td><td><span className="confidence">{(record.confidence*100).toFixed(1)}%</span></td><td>{record.frames}</td><td><Badge tone={record.status.toLowerCase().includes("persistent")?"warn":"good"}>{record.status}</Badge></td><td>{record.verification}</td><td><button type="button" className="button icon" aria-label={expanded === record.id ? "Collapse event details" : "Expand event details"} aria-expanded={expanded === record.id} onClick={event => { event.stopPropagation(); setExpanded(current => current === record.id ? null : record.id); }}><Icon name="chevron" size={16}/></button></td></tr>{expanded === record.id && <tr className="event-detail-row"><td colSpan={8}><div><strong>Event evidence</strong><span>{record.evidence ?? "No additional evidence was returned for this event."}</span><small>{new Date(record.timestamp).toLocaleString()} · Saved analysis</small></div></td></tr>}</Fragment>)}</tbody></table></div> : <div className="analysis-empty"><Icon name="search" size={25}/><strong>{records.length ? "No events match these filters" : "No events yet"}</strong><span>{records.length ? "Clear one or more filters to view available records." : "No events have been recorded yet."}</span></div>}</Card>
    <div className="log-footer"><span>Showing {filtered.length} of {records.length} events</span><span>Saved analyses</span></div>
  </div>;
}

function ModelInfo() {
  const tech = [["Detection model","Custom-trained YOLO11n","Supported class: drone"],["Tracking method",analysisBackend.isConfigured ? "BoT-SORT" : "Motion + Re-ID","Estimates track continuity within a clip"],["Video processing","OpenCV","Frame extraction and annotation"],["Analysis scripts","Python","Detection, tracking, and statistics"],["Movement export","CSV","drone_movement.csv"],["Visualization","Matplotlib","Offline trajectory plots"]];
  return <div className="content">
    <div className="model-hero"><div><Badge tone="info">Prototype pipeline</Badge><div className="section-title">Detection pipeline</div><p>Technical configuration and transparent scope documentation for the academic prototype.</p></div><div className="model-mark">Y11<span>n</span></div></div>
    <div className="split-grid"><Card><CardHeader title="Technical stack" eyebrow="IMPLEMENTED"/><div className="tech-list">{tech.map(([a,b,c])=><div key={a}><div><span>{a}</span><strong>{b}</strong></div><p>{c}</p><Badge tone="good">Available</Badge></div>)}</div></Card><div className="right-stack"><Card><CardHeader title="Evaluation status" eyebrow="MODEL METRICS"/><div className="empty-metrics"><Icon name="database" size={24}/><strong>No aggregate evaluation metrics</strong><p>Precision, recall, and mAP should only be shown when validated evaluation results are available.</p></div></Card><Card><CardHeader title="Evaluation coverage"/><p>Use independent recordings to evaluate the model. Session statistics are available in History.</p></Card></div></div>
    <Card><CardHeader title="Development roadmap" eyebrow="PLANNED CAPABILITIES"/><div className="roadmap">{["Payload / attached-object detector","Multi-frame attachment verification","Restricted-zone monitoring","End-to-end Python integration","Multi-video and difficult-light evaluation"].map((x,i)=><div key={x}><span>{String(i+1).padStart(2,"0")}</span><strong>{x}</strong><Badge>{i<2?"Next stage":"Planned"}</Badge></div>)}</div></Card>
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
  return <div className="content"><div className="split-grid"><Card><CardHeader title="Analysis defaults" eyebrow="CONFIGURATION"/><div className="settings-list"><label><span><strong>Detection confidence threshold</strong><small>Included in backend requests when an API is configured</small></span><input type="range" min=".1" max=".95" step=".05" value={draft.confidenceThreshold} onChange={event=>setDraft({...draft,confidenceThreshold:Number(event.target.value)})}/><b>{draft.confidenceThreshold.toFixed(2)}</b></label><label><span><strong>Persistent track threshold</strong><small>Positive whole number used by the basic monitoring rule</small></span><input className={!validThreshold ? "invalid" : ""} type="number" min="1" step="1" value={draft.persistenceFrames} onChange={event=>setDraft({...draft,persistenceFrames:Number(event.target.value)})}/><b>frames</b></label>{!validThreshold && <div className="field-error">Enter a positive whole number of frames.</div>}<label><span><strong>Automatically export CSV</strong><small>Downloads movement CSV after a successful analysis</small></span><input type="checkbox" checked={draft.autoExportCsv} onChange={event=>setDraft({...draft,autoExportCsv:event.target.checked})}/></label></div><div className="settings-actions"><Button onClick={save} disabled={!validThreshold}>Apply settings</Button><Button variant="secondary" onClick={reset}>Reset defaults</Button>{saved && <span><Icon name="check" size={14}/>Settings saved for this session</span>}</div></Card><Card><CardHeader title="Prototype notice" eyebrow="SYSTEM"/><div className="limitation large"><Icon name="alert" size={20}/><div><strong>Academic demonstration only</strong><span>Settings change frontend configuration and are passed to analysis requests only when a compatible API is configured.</span></div></div><div className="data-list"><div><span>Application version</span><strong>0.8.2 prototype</strong></div><div><span>Processing mode</span><strong>Prerecorded video</strong></div><div><span>Analysis API</span><strong>{analysisBackend.isConfigured ? "Configured" : "Not connected"}</strong></div><div><span>History</span><strong>{localOnly?"This browser":"Supabase"}</strong></div></div></Card></div></div>;
}

function App(){return <Account>{uid=><Workspace key={uid} uid={uid}/>}</Account>}
function Workspace({uid}:{uid:string}) {
  const {runs,update,error}=useHistory(uid);
  const [keep,setKeep]=useState(false);
  const [cardIndex,setCardIndex]=useState(0);
  const [runId,setRunId]=useState("");
  const current=runs.find(r=>r.id===runId);
  const [warning,setWarning]=useState("");
  const records=runs.flatMap(run=>run.result.events.map(e=>({...e,id:run.id+":"+e.id})));

  const [page, setPage] = useState<Page>("Overview");
  const transition = usePageMotion(page);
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
  const studio=["Video Analysis","Tracking & Trajectory","Payload Assessment"].includes(page);
  const [studioTheme,setStudioTheme]=useState<Theme>(()=>{
    try{return localStorage.getItem("hawkeye-studio")==="dark"?"dark":"light"}catch{return "light"}
  });
  useEffect(() => {
    document.documentElement.dataset.theme = studio?studioTheme:theme;
    try {
      window.localStorage.setItem("hawkeye-theme", theme);
      window.localStorage.setItem("hawkeye-studio", studioTheme);
    } catch {
      // Theme still works for the current session when storage is unavailable.
    }
  }, [theme,studio,studioTheme]);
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
    setCardIndex(0);
    setRunId("");setWarning("");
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
    setCardIndex(0);
    setRunId("");setWarning("");
    setAnalysisResult(null);
    setAnalysisStatus("idle");
  };

  const [progress, setProgress] = useState(0);
  useEffect(() => () => {
    for (const url of [analysisResult?.annotatedVideoUrl,analysisResult?.movementCsvUrl,analysisResult?.auditCsvUrl])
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
    setCardIndex(0);
    setRunId("");setWarning("");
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
      const entry:Entry={id:crypto.randomUUID(),title:result.videoName,links:Array.from(automatic),
        result:{...result,annotatedVideoUrl:undefined,movementCsvUrl:undefined,auditCsvUrl:undefined,trajectoryImageUrl:undefined}};
      setRunId(entry.id);
      const media=keep && localOnly && result.annotatedVideoUrl?.startsWith("blob:") ? fetch(result.annotatedVideoUrl).then(r=>r.blob()) : undefined;
      if(keep && localOnly) {
        entry.original=selectedVideo.file;
        void (async()=>{
          try {entry.annotated=await media;await update(entry)}
          catch {setWarning("Video storage failed. Saving results only.");await update({...entry,original:undefined,annotated:undefined})}
        })().catch(()=>{});
      } else void update(entry);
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
    window.scrollTo({top:0,behavior:"instant"});
  };
  function restore(entry:Entry){
    resetVideo();
    setRunId(entry.id);
    setLinks(new Map(entry.links));
    if(entry.original)setSelectedVideo({file:entry.original,previewUrl:URL.createObjectURL(entry.original)});
    setAnalysisResult({...entry.result,annotatedVideoUrl:entry.annotated?URL.createObjectURL(entry.annotated):undefined});
    setAnalysisStatus("completed");
    navigate("Overview");
  }
  function remove(entry:Entry){
    if(confirm("Delete "+entry.title+" and its saved results?")) void update(entry.id).then(()=>{
      if(entry.id===runId) resetVideo();
    }).catch(()=>{});
  }
  useLayoutEffect(()=>{
    if(analysisResult && page==="Video Analysis") window.scrollTo({top:0,behavior:"instant"});
  },[analysisResult,page]);
  function showResults() {
    navigate("Video Analysis");
    requestAnimationFrame(()=>document.querySelector<HTMLElement>(".wheel")?.focus({preventScroll:true}));
  }
  function openSection(next:Page, index:number){
    setCardIndex(index);
    if(next!=="Video Analysis") return navigate(next);
    jumpToVideo();
  }
  function jumpToVideo(){
    const workspace = document.getElementById("analysis-workspace");
    workspace?.focus({preventScroll:true});
    workspace?.scrollIntoView({behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"});
  }
  const content = page === "Overview" ? <Overview runs={runs} openPage={navigate} video={selectedVideo} status={analysisStatus} result={analysisResult}/> : page === "Video Analysis" ? <VideoAnalysis marks={current?.marks??[]} saveMarks={current && selectedVideo ? marks=>update({...current,marks}):undefined} progress={progress} video={selectedVideo} status={analysisStatus} result={analysisResult} settings={settings} onSelectVideo={selectVideo} onReset={resetVideo} onRun={runAnalysis} stage={analysisStage} requestError={requestError} onDuration={duration => {
    if (Number.isFinite(duration)) setSelectedVideo(current => current && { ...current, duration });
  }}/> : page === "Tracking & Trajectory" ? <Trajectory src={selectedVideo?.previewUrl??analysisResult?.annotatedVideoUrl} openVideo={()=>navigate("Video Analysis")} result={analysisResult} links={links} setLinks={value=>{setLinks(value);if(current)void update({...current,links:Array.from(value)})}}/> : page === "Payload Assessment" ? <><PayloadEvidence key={runId} file={selectedVideo?.file} result={analysisResult ?? undefined} saved={current?.payload} save={current ? payload=>update({...current,payload}):undefined}/><Parcel save={current ? measurements=>{void update({...current,measurements})}:undefined} src={selectedVideo?.previewUrl} choose={() => navigate("Video Analysis")}/>{analysisResult?.assessment && <TrackSummary result={analysisResult}/>}</> : page === "Event Logs" ? <History runs={runs} open={restore} remove={remove} update={update} events={<Logs records={records}/>}/> : page === "Dataset & Model" ? <ModelInfo/> : <Settings settings={settings} onSave={setSettings}/>;
  return <div className={"app editorial"+(page==="Overview"&&!analysisResult&&!selectedVideo?" landing":"")+(studio?" studio":"")} data-theme={studio?studioTheme:theme}>
    <Header results={analysisResult ? page==="Video Analysis" ? jumpToVideo : showResults : undefined} page={page} navigate={navigate} theme={studio?studioTheme:theme} setTheme={studio?setStudioTheme:setTheme}/>
    <main>
      {(error||warning)&&<div className="wrap notice error-notice" role="alert">{error||warning}</div>}
      <div ref={transition} key={page} className="page-transition">
        {analysisResult && page==="Video Analysis" &&
          <Results key={runId} result={analysisResult} source={analysisResult.annotatedVideoUrl ?? selectedVideo?.previewUrl}
            initial={cardIndex} open={openSection}/>}
        {page === "Overview" ? content : <div id="analysis-workspace" tabIndex={-1} className="wrap workspace">
          <div className="workspace-title">
            <h1>{page==="Event Logs"?"History & logs":page}</h1>
            {selectedVideo && page!=="Video Analysis" && <span className="source-name"><Icon name="file" size={15}/>{selectedVideo.file.name}</span>}
          {page==="Video Analysis" && localOnly && <label className="keep-media"><input type="checkbox" checked={keep} onChange={e=>setKeep(e.target.checked)}/>Save video with results on this device</label>}
          </div>
          {content}
        </div>}
      </div>
    </main>
    <footer className="wrap"><span>Hawkeye · Drone video analysis</span><span>{analysisBackend.label}</span></footer>
  </div>;
}

export default App;
