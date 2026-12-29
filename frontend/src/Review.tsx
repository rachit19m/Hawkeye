import {useMemo, useRef, useState, useEffect, type RefObject} from "react"
import type {AnalysisResult} from "./services/analysis"
import type {reviewGroups} from "./returnReview"

export function frameAt(result:AnalysisResult, seconds:number){
  const times=result.frameTimes
  if(!times?.length)return Math.max(0,Math.min(result.frameCount-1,Math.floor(seconds*(result.fps||0)+.001)))
  let lo=0,hi=times.length
  while(lo+1<hi){
    const mid=(lo+hi)>>1
    if(times[mid]<=seconds+.0005)lo=mid
    else hi=mid
  }
  return lo
}

function at(result:AnalysisResult,index:number){
  return result.frameTimes?.[index]??index/(result.fps||1)
}

export function Timeline({result,video,frame}:{result:AnalysisResult;video:RefObject<HTMLVideoElement|null>;frame:number}){
  const count=result.frameCount
  const ranges=useMemo(()=>{
    const items=new Uint8Array(count)
    for(const track of result.tracks)for(const d of track.detections)items[d.frame]=1
    for(const d of result.motionEstimates??[])if(!items[d.frame])items[d.frame]=2
    const spans=[]
    for(let i=0;i<count;){
      let j=i+1
      while(j<count&&items[j]===items[i])j++
      if(items[i])spans.push(<rect key={i} x={i} width={j-i} height="1" fill={items[i]===1?"#4be6c1":"#ffcc66"}/>)
      i=j
    }
    return spans
  },[result,count])
  if(!count||(!result.frameTimes?.length&&!result.fps))return null
  function seek(i:number){
    const el=video.current
    if(!el)return
    el.pause()
    const t=at(result,i)
    // Seek inside the frame to avoid container time-base rounding at boundaries.
    el.currentTime=t+Math.min(.002,Math.max(0,(at(result,i+1)-t)/2))
  }
  return <div className="timeline">
    <div className="range-map">
      <svg viewBox={`0 0 ${count} 1`} preserveAspectRatio="none" aria-hidden="true">{ranges}</svg>
      <input aria-label="Seek to frame" type="range" min="0" max={Math.max(0,count-1)} value={frame} onChange={e=>seek(+e.target.value)}/>
    </div>
    <div className="timeline-bar">
      <button aria-label="Previous frame" title="Previous frame" disabled={frame<=0} onClick={()=>seek(frame-1)}>❮</button>
      <span>Frame {frame} / {count-1}</span>
      <button aria-label="Next frame" title="Next frame" disabled={frame>=count-1} onClick={()=>seek(frame+1)}>❯</button>
      <span className="legend"><i/>Detection{!!result.motionEstimates?.length&&<><i/>Motion estimate</>}</span>
    </div>
  </div>
}

type Groups=ReturnType<typeof reviewGroups>
const colors=["#5fcaff","#ffbf66","#42e1ae","#c39aff","#ff8397","#eeef85"]
export default function PathReview({result,src,groups,selected,onSelect}:{
  result:AnalysisResult;src?:string;groups:Groups;selected:string;onSelect:(id:string)=>void
}){
  const [all,setAll]=useState(false)
  const [estimates,setEstimates]=useState(true)
  // Estimates describe automatic links. Never reassign them to a manual regrouping.
  const originalGroups=groups.every(t=>t.parts.every(p=>String(result.reidLinks?.[p.id]??p.id)===t.id))
  const available=originalGroups&&!!result.motionEstimates?.length
  const [zoom,setZoom]=useState(1)
  const [offset,pan]=useState({x:0,y:0})
  const drag=useRef<{x:number;y:number}|null>(null)
  const video=useRef<HTMLVideoElement>(null)
  const [frame,setFrame]=useState(0)
  const [playing,play]=useState(false)
  const [failed,fail]=useState(false)
  const timed=!!(result.frameTimes?.length||result.fps)
  const media=!!src&&!failed&&timed
  const duration=result.frameCount
  const series=useMemo(()=>{
    const active=groups.filter(g=>all||g.id===selected)
    let lowX=Infinity,lowY=Infinity,highX=-Infinity,highY=-Infinity
    const motion=available&&estimates?(result.motionEstimates??[]).filter(p=>all||p.id===selected):[]
    function extend(p:{x:number;y:number}){
      lowX=Math.min(lowX,p.x);highX=Math.max(highX,p.x)
      lowY=Math.min(lowY,p.y);highY=Math.max(highY,p.y)
    }
    for(const t of active)for(const p of t.detections)extend(p)
    for(const p of motion)extend(p)
    const ratio=Math.min(630/Math.max(1,highX-lowX),285/Math.max(1,highY-lowY))
    return active.map(t=>{
      const color=colors[groups.indexOf(t)%colors.length]
      const pts=t.detections.map((p,i)=>{
        const prev=t.detections[i-1]
        return {x:350+(p.x-(lowX+highX)/2)*ratio,y:180+(p.y-(lowY+highY)/2)*ratio,frame:p.frame,
          start:!prev||prev.frame+1!==p.frame||prev.rawId!==p.rawId}
      })
      const path=pts.map(p=>(p.start?"M":"L")+p.x.toFixed(2)+" "+p.y.toFixed(2)).join(" ")
      const lookup=new Map(pts.map(p=>[p.frame,p]))
      const positions=motion.filter(p=>p.id===t.id).map(p=>({
        frame:p.frame,x:350+(p.x-(lowX+highX)/2)*ratio,y:180+(p.y-(lowY+highY)/2)*ratio
      }))
      const estimated=positions.map((p,i)=>(positions[i-1]?.frame===p.frame-1?"L":"M")+p.x.toFixed(2)+" "+p.y.toFixed(2)).join(" ")
      return {color,id:t.id,pts,path,lookup,estimated,extra:new Map(positions.map(p=>[p.frame,p]))}
    })
  },[groups,selected,all,estimates,available,result])
  useEffect(()=>{
    const v=video.current
    if(!v||!media||!v.requestVideoFrameCallback)return
    let token:number
    const update:VideoFrameRequestCallback=(_,meta)=>{
      setFrame(frameAt(result,meta.mediaTime))
      token=v.requestVideoFrameCallback(update)
    }
    token=v.requestVideoFrameCallback(update)
    return ()=>v.cancelVideoFrameCallback(token)
  },[media,result,src])
  useEffect(()=>{
    if(media||!playing)return
    const tick=setInterval(()=>setFrame(f=>(f+1)%Math.max(1,duration)),50)
    return ()=>clearInterval(tick)
  },[media,playing,duration])
  function reset(){setZoom(1);pan({x:0,y:0})}
  useEffect(reset,[all,selected])
  const title=series.find(t=>t.id===selected)
  const current=title?.lookup.get(frame)
  return <section className="card path-review">
    <div className="card-header">
      <div><div className="eyebrow">Image coordinates · pixels</div><h2 className="card-title">Flight path</h2></div>
      <div className="trajectory-actions">
        {available&&<label><input type="checkbox" checked={estimates} onChange={e=>setEstimates(e.target.checked)}/> Motion estimates</label>}
        {groups.length>1&&<button className="button secondary" aria-pressed={all} onClick={()=>setAll(!all)}>{all?"Isolate track":"Show all tracks"}</button>}
        <div className="zoom-tools">
          <button aria-label="Zoom out" disabled={zoom<=1} onClick={()=>zoom<=1.5?reset():setZoom(zoom-.5)}>−</button>
          <button aria-label="Reset chart" onClick={reset}>{Math.round(zoom*100)}%</button>
          <button aria-label="Zoom in" disabled={zoom>=6} onClick={()=>setZoom(zoom+.5)}>+</button>
        </div>
      </div>
    </div>
    <div className={"flight-review"+(media?" with-clip":"")}>
      {media&&<video muted controls playsInline ref={video} src={src} aria-label="Flight path video"
        onError={()=>fail(true)} onSeeked={e=>setFrame(frameAt(result,e.currentTarget.currentTime))}
        onTimeUpdate={e=>{if(!("requestVideoFrameCallback" in HTMLVideoElement.prototype))setFrame(frameAt(result,e.currentTarget.currentTime))}}/>}
      <div className="plot">
        <svg viewBox="0 0 700 360" role="img" aria-label="Drone paths. Drag to pan." style={{cursor:zoom>1?"grab":"auto",touchAction:zoom>1?"none":"pan-y"}}
          onPointerDown={e=>{if(zoom<=1)return;e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY}}}
          onLostPointerCapture={()=>drag.current=null}
          onPointerMove={e=>{
            if(!drag.current)return
            const r=e.currentTarget.getBoundingClientRect(),scale=Math.max(700/r.width,360/r.height)
            const dx=(e.clientX-drag.current.x)*scale,dy=(e.clientY-drag.current.y)*scale
            drag.current={x:e.clientX,y:e.clientY}
            const clamp=(v:number,n:number)=>Math.max(-n*(zoom-1),Math.min(n*(zoom-1),v))
            pan(o=>({x:clamp(o.x+dx,350),y:clamp(o.y+dy,180)}))
          }}>
          <g transform={`translate(${350+offset.x} ${180+offset.y}) scale(${zoom}) translate(-350 -180)`}>
          {series.map(t=>{
            const here=t.lookup.get(frame)??t.extra.get(frame)
            return <g key={t.id} style={{color:t.color}} opacity={t.id===selected?1:.72}>
              {t.estimated&&<path d={t.estimated} stroke="#ffcc66" strokeDasharray="4 3" strokeWidth="2" vectorEffect="non-scaling-stroke" fill="none"/>}
              <path d={t.path} className="chart-line" style={{stroke:t.color,strokeWidth:2}}/>
              {t.pts.filter(p=>p.start).map(p=><circle key={p.frame} cx={p.x} cy={p.y} r={3/zoom} fill="currentColor"/>)}
              {here&&<g color={t.extra.has(frame)?"#ffcc66":t.color} transform={`translate(${here.x} ${here.y}) scale(${1/zoom})`}><circle r="15" fill="currentColor" fillOpacity=".2"/><circle r="6" fill="currentColor" stroke="white" strokeWidth="2"/></g>}
            </g>
          })}
          </g>
        </svg>
      </div>
    </div>
    <div className="plot-key">
      {series.map(t=><button key={t.id} aria-pressed={selected===t.id} onClick={()=>onSelect(t.id)}><i style={{background:t.color}}/>ID {t.id}</button>)}
      <span>{current?"Detected":title?.extra.has(frame)?"Motion estimate":"No detection"} · frame {frame}</span>
    </div>
    {media?<Timeline result={result} video={video} frame={frame}/>:<div className="scrubber"><button className="button secondary" onClick={()=>play(!playing)}>{playing?"Pause":"Replay path"}</button><input aria-label="Path frame" type="range" min={0} max={Math.max(0,duration-1)} value={frame} onChange={e=>{play(false);setFrame(+e.target.value)}}/></div>}
    <small>{available&&estimates?"Dashed amber paths show estimates. ":""}Detection paths break at gaps and raw ID changes. Zoom in and drag to pan.</small>
  </section>
}
