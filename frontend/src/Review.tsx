import {useMemo, useRef, useState, useEffect} from "react"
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

type Groups=ReturnType<typeof reviewGroups>
const colors=["#0a908a","#c95819","#9250d7","#c73379","#558219","#bd8400"]
export default function PathReview({result,groups,selected,onSelect,frame}:{
  result:AnalysisResult;groups:Groups;selected:string;onSelect:(id:string)=>void;frame:number
}){
  const [all,setAll]=useState(false)
  const [estimates,setEstimates]=useState(true)
  const available=!!result.motionEstimates?.length
  const [zoom,setZoom]=useState(1)
  const [offset,pan]=useState({x:0,y:0})
  const drag=useRef<{x:number;y:number}|null>(null)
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
      const color=t.id===selected?"var(--signal)":colors[groups.indexOf(t)%colors.length]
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
      return {color,id:t.id,starts:pts.filter(p=>p.start),path,lookup,estimated,extra:new Map(positions.map(p=>[p.frame,p]))}
    })
  },[groups,selected,all,estimates,available,result])
  function reset(){setZoom(1);pan({x:0,y:0})}
  useEffect(reset,[all,selected])
  const title=series.find(t=>t.id===selected)
  const current=title?.lookup.get(frame)
  return <section className="route-panel" aria-label="Flight path in image pixels">
    <div className="path-tools">
      {groups.length>1?<button className="compare-paths" aria-pressed={all} onClick={()=>setAll(!all)}>{all?"Isolate track":"Show all tracks"}</button>:<span>Image coordinates · px</span>}
      <div className="zoom-tools">
        <button aria-label="Zoom out" disabled={zoom<=1} onClick={()=>zoom<=1.5?reset():setZoom(zoom-.5)}>−</button>
        <button aria-label="Reset chart" onClick={reset}>{Math.round(zoom*100)}%</button>
        <button aria-label="Zoom in" disabled={zoom>=6} onClick={()=>setZoom(zoom+.5)}>+</button>
      </div>
    </div>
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
              {t.estimated&&<path d={t.estimated} stroke="#df9023" strokeDasharray="4 3" strokeWidth="2" vectorEffect="non-scaling-stroke" fill="none"/>}
              <path d={t.path} className="chart-line" style={{stroke:t.color,strokeWidth:2.4}}/>
              {t.starts.map(p=><circle key={p.frame} cx={p.x} cy={p.y} r={3/zoom} fill="currentColor"/>)}
              {here&&<g color={t.extra.has(frame)?"#df9023":t.color} transform={`translate(${here.x} ${here.y}) scale(${1/zoom})`}><circle r="15" fill="currentColor" fillOpacity=".2"/><circle r="8" fill="currentColor" stroke="white" strokeWidth="2"/></g>}
            </g>
          })}
          </g>
        </svg>
      </div>
    <div className="plot-key">
      {all&&series.map(t=><button aria-label={"Highlight ID "+t.id} key={t.id} aria-pressed={selected===t.id} onClick={()=>onSelect(t.id)}><i style={{background:t.color}}/>ID {t.id}</button>)}
      <span>{current?"Detected":title?.extra.has(frame)?"Motion estimate":"No detection"} · frame {frame}</span>
    </div>
    {available&&<label><input type="checkbox" checked={estimates} onChange={e=>setEstimates(e.target.checked)}/> Motion estimates · dashed amber</label>}
  </section>
}
