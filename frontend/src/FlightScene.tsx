import { useEffect, useRef, useState } from "react";
import type { mountScene } from "./drone";

export default function FlightScene() {
  const ref = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof mountScene>>(undefined);
  const [ready,setReady] = useState(false);
  const [paused,setPaused] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setPaused(media.matches);
    media.addEventListener("change",update);
    let disposed = false;
    import("./drone").then(({mountScene}) => {
      if (disposed) return;
      scene.current = mountScene(ref.current!, () => setReady(true), () => setReady(false));
    }).catch(() => { if (!disposed) setReady(false) });
    return () => {
      disposed = true;
      media.removeEventListener("change",update);
      scene.current?.dispose();
      scene.current = undefined;
    };
  },[]);
  useEffect(() => scene.current?.pause(paused),[paused,ready]);

  return <>

    <div className="flight-scene">
      <div className="scene-caption" aria-hidden="true">FIG. 01 &nbsp; / &nbsp; QUADCOPTER</div>
      <div className="drone-shadow"/>
      {!ready && <img src="/quadcopter.webp" alt="Quadcopter" className="model-poster"/>}
      <canvas className="motion-canvas" ref={ref} data-ready={ready}
        tabIndex={ready ? 0 : -1} aria-hidden={!ready}
        aria-label="3D quadcopter. Drag or use the left and right arrows to rotate. Press Home to reset."
        onKeyDown={event => {
          if (event.key === "Home") scene.current?.reset();
          else if (event.key === "ArrowLeft" || event.key === "ArrowRight")
            scene.current?.rotate(event.key === "ArrowLeft" ? -.24 : .24);
          else return;
          event.preventDefault();
        }}/>
      {ready && <div className="scene-controls">
        <span>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <path d="M8 16C4 15.5 2 14 2 12c0-3 5-5 10-5s10 2 10 5c0 2.5-3.5 4.5-9 4.5m3-3-3.5 3 3.5 3"/>
          </svg>
          Drag to rotate
        </span>
        <button type="button" onClick={()=>scene.current?.top()} aria-label="Top view" title="Top view">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="m12 3 10 6-10 6L2 9Zm-10 12 10 6 10-6"/></svg>
        </button>
        <button type="button" onClick={()=>scene.current?.reset()} aria-label="Reset 3D view" title="Reset 3D view">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 11a9 9 0 119 10 9 9 0 01-8-5M3 4v7h7"/></svg>
        </button>
        <button type="button" onClick={()=>setPaused(!paused)} aria-label={paused ? "Play animation" : "Pause animation"} title={paused ? "Play animation" : "Pause animation"}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={paused ? "M6 3v18l14-9z" : "M5 4h5v16H5zM14 4h5v16h-5z"}/></svg>
        </button>
      </div>}
    </div>
  </>;
}
