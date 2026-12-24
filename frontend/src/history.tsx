import {ManualList, type Mark} from "./ManualReview";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createClient } from "@supabase/supabase-js";
import type { AnalysisResult } from "./services/analysis";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const cloud = url && key ? createClient(url,key) : null;
export const localOnly = !url && !key;
export type Entry = {
  id: string;
  title: string;
  result: AnalysisResult;
  links: [string,string][];
  original?: File;
  annotated?: Blob;
  measurements?: object;
  marks?: Mark[];
};

export function Account({children}:{children:(uid:string)=>ReactNode}) {
  const [uid,setUid]=useState<string>();
  const [message,setMessage]=useState("");
  useEffect(()=>{
    const subscription=cloud?.auth.onAuthStateChange((_,session)=>setUid(session?.user.id ?? ""));
    return ()=>subscription?.data.subscription.unsubscribe();
  },[]);
  if(localOnly) return children("local");
  if(!cloud) return <p role="alert">Incomplete history configuration.</p>;
  if(uid===undefined) return <p>Checking account…</p>;
  if(uid) return <><button className="button secondary" onClick={()=>cloud.auth.signOut()}>Sign out</button>{children(uid)}</>;
  return <form className="wrap card content" style={{maxWidth:460,marginTop:80}} onSubmit={async e=>{
    e.preventDefault();
    const email=String(new FormData(e.currentTarget).get("email"));
    const {error}=await cloud.auth.signInWithOtp({email,options:{emailRedirectTo:location.origin}});
    setMessage(error?.message ?? "Check your email for a sign-in link.");
  }}>
    <h1 className="section-title">Sign in to Hawkeye</h1>
    <button type="button" className="button secondary" onClick={async()=>{
      const {error}=await cloud.auth.signInWithOAuth({provider:"google",options:{redirectTo:location.origin}});
      if(error)setMessage(error.message);
    }}>Continue with Google</button>
    <input type="email" name="email" required placeholder="Email address" aria-label="Email address"/>
    <button className="button primary">Email me a sign-in link</button>
    <p role="status">{message}</p>
  </form>;
}

function local(change?:Entry|string):Promise<Entry[]> {
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open("hawkeye-history",1);
    open.onupgradeneeded=()=>open.result.createObjectStore("runs",{keyPath:"id"});
    open.onerror=()=>reject(open.error);
    open.onblocked=()=>reject(Error("Database blocked"));
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction("runs",change?"readwrite":"readonly");
      const table=tx.objectStore("runs");
      tx.onabort=()=>{db.close();reject(tx.error)};
      if(typeof change==="string") table.delete(change);
      else if(change) table.put(change);
      const rows=table.getAll();
      tx.oncomplete=()=>{db.close();resolve(rows.result)};
    };
  });
}

async function records(uid:string,change?:Entry|string):Promise<Entry[]> {
  if(!cloud) return local(change);
  const table=cloud.from("hawkeye_runs");
  if(change){
    const {error}=typeof change==="string"
      ? await table.delete().eq("owner",uid).eq("id",change)
      : await table.upsert({id:change.id,owner:uid,record:change});
    if(error) throw error;
  }
  const {data,error}=await table.select("record").eq("owner",uid);
  if(error) throw error;
  return data.map(row=>row.record as Entry);
}

export function useHistory(uid:string){
  const [runs,setRuns]=useState<Entry[]>([]);
  const [error,setError]=useState("");
  const queue=useRef(Promise.resolve());
  function update(change?:Entry|string){
    const task=queue.current.then(async()=>{
      const rows=await records(uid,change);
      setRuns(rows.sort((a,b)=>Date.parse(b.result.processedAt)-Date.parse(a.result.processedAt)));
      setError("");
    });
    queue.current=task.catch(()=>setError(change?"History update failed. Check storage or connection.":"Could not load history."));
    return task;
  }
  useEffect(()=>{void update()},[uid]);
  return {runs,update,error};
}

export function History({runs,open,update,remove,events}:{
  runs:Entry[];open:(entry:Entry)=>void;update:(entry:Entry)=>Promise<void>;
  remove:(entry:Entry)=>void;events:ReactNode;
}) {
  const [tab,setTab]=useState(false);
  const [query,search]=useState("");
  const [date,filter]=useState("");
  const visible=runs.filter(({title,result:r})=>
    (title+" "+r.videoName).toLowerCase().includes(query.toLowerCase()) &&
    (!date || new Date(r.processedAt).toLocaleDateString("sv-SE")===date));
  return <div className="content">
    <div className="trajectory-actions"><div className="view-switch">
      <button aria-pressed={!tab} className={tab?"":"active"} onClick={()=>setTab(false)}>Analysis history</button>
      <button aria-pressed={tab} className={tab?"active":""} onClick={()=>setTab(true)}>Event logs</button>
    </div></div>
    <p>{localOnly?"Saved in this browser on this site. Anyone using this browser profile can see these records. Clearing site data removes them.":"Saved to your account. Video files stay on your device."}</p>
    {tab?events:<>
      <div className="filterbar"><input placeholder="Search by video or title" aria-label="Search history" value={query} onChange={e=>search(e.target.value)}/>
      <input type="date" aria-label="Analysis date" value={date} onChange={e=>filter(e.target.value)}/>
      <button className="button secondary" onClick={()=>{search("");filter("")}}>Clear</button></div>
      {!visible.length && <div className="card compact-empty"><strong>{runs.length?"No matching analyses":"No saved analyses yet"}</strong><span>Completed analyses are saved automatically.</span></div>}
      {visible.map(entry=>{
        const r=entry.result;
        const points=r.tracks.flatMap(t=>t.detections);
        const score=points.length?(100*points.reduce((acc,p)=>acc+p.confidence,0)/points.length).toFixed(1)+"%":"—";
        return <section key={entry.id} className="card">
          <div className="card-header"><div><h2 className="card-title">{entry.title}</h2>
          <p>{entry.title!==r.videoName && r.videoName+" · "}{new Date(r.processedAt).toLocaleString()} · {r.tracks.length} tracks · {r.frameCount} frames · {score} mean confidence</p></div>
          <div className="trajectory-actions">
            <button className="button primary" onClick={()=>open(entry)}>View analysis</button>
            <button className="button secondary" onClick={()=>{const title=prompt("Analysis title",entry.title)?.trim();if(title)void update({...entry,title})}}>Rename</button>
            <button className="button secondary" onClick={()=>remove(entry)}>Delete</button>
          </div></div>
          <small>Confidence threshold {r.analysisOptions.confidenceThreshold} · Persistence {r.analysisOptions.persistenceFrames} frames · {entry.original?"Video saved":"Results only"}</small>
          {entry.marks?.length ? <ManualList marks={entry.marks}/> : null}
          {entry.measurements && <details><summary>Parcel measurements</summary><pre style={{whiteSpace:"pre-wrap"}}>{JSON.stringify(entry.measurements,null,2)}</pre></details>}
        </section>
      })}
    </>}
  </div>
}
