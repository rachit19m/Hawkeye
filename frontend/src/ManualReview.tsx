import {useRef,useState,type RefObject} from "react";

export type Mark={seconds:number;x:number;y:number;width:number;height:number};
export type ReviewProps={marks:Mark[];saveMarks?:(marks:Mark[])=>Promise<void>};

export function ManualList({marks,seek,remove}:{marks:Mark[];seek?:(t:number)=>void;remove?:(index:number)=>void}){
  function download(){
    const csv=["source,seconds,x_px,y_px,frame_width,frame_height",...marks.map(m=>["manual",m.seconds,m.x,m.y,m.width,m.height].join(","))];
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob([csv.join("\n")],{type:"text/csv"}));
    link.download="manual-observations.csv";
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  }
  return marks.length ? <div className="manual-list">
    <div className="card-header"><strong>Manual observations ({marks.length})</strong>
      <button className="button ghost" onClick={download}>Export manual CSV</button></div>
    <div className="table-wrap"><table><thead><tr><th>Time</th><th>Position (px)</th><th>Source</th>{remove&&<th/>}</tr></thead>
    <tbody>{marks.map((m,i)=><tr key={m.seconds}>
      <td>{seek?<button className="button ghost" onClick={()=>seek(m.seconds)}>{m.seconds.toFixed(3)} s</button>:m.seconds.toFixed(3)+" s"}</td>
      <td>{m.x}, {m.y}</td><td>Manual</td>
      {remove&&<td><button className="button secondary" onClick={()=>remove(i)}>Remove</button></td>}
    </tr>)}</tbody></table></div>
  </div>:null;
}

export default function ManualReview({video,marks,saveMarks}:ReviewProps & {video:RefObject<HTMLVideoElement|null>}){
  const frame=useRef<HTMLCanvasElement>(null);
  const [draft,setDraft]=useState<Mark>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  if(!saveMarks) return null;
  function capture(){
    const v=video.current!, canvas=frame.current!;
    v.pause();
    if(v.seeking || v.readyState<2 || !v.videoWidth){setMessage("Wait for the video frame to load and try again.");return}
    const width=canvas.width=v.videoWidth,height=canvas.height=v.videoHeight;
    canvas.getContext("2d")!.drawImage(v,0,0);
    const seconds=v.currentTime;
    setDraft(marks.find(m=>m.seconds===seconds)??{seconds,width,height,x:Math.floor(width/2),y:Math.floor(height/2)});
    setMessage("");
  }
  async function change(next:Mark[]){
    if(busy || !saveMarks)return;
    setBusy(true);
    try{await saveMarks(next);setDraft(undefined);setMessage("Manual observations updated.")}
    catch{setMessage("Could not save changes. Try again.")}
    finally{setBusy(false)}
  }
  return <section className="manual-review">
    <strong>Manual review</strong>
    <p>Pause on the source video and mark the same object at different times. These points stay separate from AI counts and confidence.</p>
    <button className="button secondary" disabled={busy} onClick={capture}>Mark current frame</button>
    <div hidden={!draft}>
      <p>Click the object or use the arrow keys to move the marker. Saving again at the same time replaces that point.</p>
      <div style={{position:"relative"}}>
        <canvas ref={frame} tabIndex={0} aria-label="Select position in paused frame" style={{width:"100%",cursor:"crosshair"}}
          onClick={e=>{
            if(!draft)return;
            const r=e.currentTarget.getBoundingClientRect();
            setDraft({...draft,x:Math.min(draft.width-1,Math.floor((e.clientX-r.left)*draft.width/r.width)),y:Math.min(draft.height-1,Math.floor((e.clientY-r.top)*draft.height/r.height))});
          }}
          onKeyDown={e=>{
            if(!draft||!e.key.startsWith("Arrow"))return;
            e.preventDefault();
            const dx=Number(e.key==="ArrowRight")-Number(e.key==="ArrowLeft");
            const dy=Number(e.key==="ArrowDown")-Number(e.key==="ArrowUp");
            setDraft({...draft,x:Math.max(0,Math.min(draft.width-1,draft.x+dx)),y:Math.max(0,Math.min(draft.height-1,draft.y+dy))});
          }}/>
        {draft&&<span className="manual-pin" style={{left:100*(draft.x+.5)/draft.width+"%",top:100*(draft.y+.5)/draft.height+"%"}}/>}
      </div>
      {draft&&<div className="trajectory-actions">
        <output>{draft.seconds.toFixed(3)} s · {draft.x}, {draft.y} px</output>
        <button className="button primary" disabled={busy} onClick={()=>change([...marks.filter(m=>m.seconds!==draft.seconds),draft].sort((a,b)=>a.seconds-b.seconds))}>Save point</button>
        <button className="button ghost" onClick={()=>setDraft(undefined)}>Cancel</button>
      </div>}
    </div>
    <div role="status">{message}</div>
    <ManualList marks={marks} seek={time=>{const v=video.current!;v.pause();v.currentTime=time;setDraft(undefined)}} remove={index=>change(marks.filter((_,i)=>index!==i))}/>
  </section>;
}
