import { distantModel } from "./distantModel";
import { numberTracks } from "./trackIds";
import { silhouettes, paths, inspectTiles, supportedRuns } from "./distant";
import { background, foreground, gray, motionGaps, trace, type Center, type MotionEstimate } from "./motion";
import { TrackEvidence, associate, duplicate, isolated, updateMotion, type Box } from "./association";
import * as ort from "onnxruntime-web/wasm";
import wasm from "../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url";
import mjs from "../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url";
import {Input, BlobSource, ALL_FORMATS, VideoSampleSink, Output, WebMOutputFormat, BufferTarget, CanvasSource} from "mediabunny";
import type {AnalysisRequest, AnalysisResult, TrackResult} from "./analysis";

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = {wasm:new URL(wasm,location.href).href,mjs:new URL(mjs,location.href).href};
// Pack four resolutions into one inference. Centers are in model pixels.
const views=[[160,160,288],[480,160,248],[160,480,304],[480,480,272]];
type Feature = {p:Float32Array; color:number[]; box:Box};
type Track = TrackResult & {head:Feature[]; tail:Feature[]; last:Box; time:number; start:number; vx:number; vy:number; evidence:TrackEvidence};

function describe(ctx:CanvasRenderingContext2D,box:Box) {
  const {x,y,width:w,height:h}=box;
  if(Math.min(w,h)<12||x<=w/2||y<=h/2||x+w/2>=640||y+h/2>=640)return;
  const crop=document.createElement("canvas");
  crop.width=crop.height=16;
  const small=crop.getContext("2d")!;
  small.imageSmoothingQuality="high";
  small.drawImage(ctx.canvas,x-w/2,y-h/2,w,h,0,0,16,16);
  const d=small.getImageData(0,0,16,16).data, p=new Float32Array(256),color=[0,0,0];
  for(let i=0;i<256;i++){
    p[i]=.299*d[i*4]+.587*d[i*4+1]+.114*d[i*4+2];
    if(i%16>=4&&i%16<12&&i>=64&&i<192)for(let k=0;k<3;k++)color[k]+=d[i*4+k]/64;
  }
  const mean=p.reduce((a,b)=>a+b,0)/256;
  const norm=Math.sqrt(p.reduce((s,v)=>s+(v-mean)**2,0));
  if(norm<12*16)return;
  return {box,color,p:p.map(v=>(v-mean)/norm)};
}

function match(tracks:Track[]) {
  const links:Record<string,number>={};
  const incoming=new Map<Track,[number,Track][]>(),outgoing=new Map<Track,[number,Track][]>();
  for(const a of tracks){
    const tail=a.tail.filter(f=>a.last.frame-f.box.frame<10);
    if(tail.length<3)continue;
    for(const b of tracks){
      if(b.start>a.time+10)break;
      if(b.start<=a.time||b.head.length<3)continue;
      const scores=tail.flatMap(u=>b.head.map(v=>{
        if([u.box.width/v.box.width,u.box.height/v.box.height].some(r=>r<.65||r>1.55)
          ||u.color.some((c,i)=>Math.abs(c-v.color[i])>45))return 0;
        return u.p.reduce((sum,x,i)=>sum+x*v.p[i],0);
      })).sort((x,y)=>x-y);
      const score=(scores[Math.floor(scores.length/2)]+scores[Math.floor((scores.length-1)/2)])/2;
      if(score<.75)continue;
      incoming.set(b,[...(incoming.get(b)??[]),[score,a]]);
      outgoing.set(a,[...(outgoing.get(a)??[]),[score,b]]);
    }
  }
  function unique(list:[number,Track][]=[]){
    list.sort((a,b)=>b[0]-a[0]);
    if(list.length&&list[0][0]>=.85&&(!list[1]||list[0][0]-list[1][0]>=.1))return list[0][1];
  }
  for(const b of tracks){
    const a=unique(incoming.get(b));
    if(a&&unique(outgoing.get(a))===b)links[b.id]=links[a.id]??Number(a.id);
  }
  return links;
}

export async function webAnalysis({video,settings,signal,onStage,onProgress}:AnalysisRequest):Promise<AnalysisResult>{
  if(typeof VideoDecoder==="undefined")throw Error("Local analysis requires WebCodecs. Try current desktop Chrome or Edge.");
  const input=new Input({formats:ALL_FORMATS,source:new BlobSource(video)});
  const stream=await input.getPrimaryVideoTrack();
  if(!stream||!stream.codec||!await stream.canDecode())throw Error("Cannot decode this clip. Try an H.264 MP4 or VP9 WebM.");
  const sink=new VideoSampleSink(stream);
  const duration=await stream.computeDuration();
  const w=stream.displayWidth,h=stream.displayHeight;
  const scale=640/Math.max(w,h), dx=(640-w*scale)/2,dy=(640-h*scale)/2;
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=640;
  const ctx=canvas.getContext("2d",{willReadFrequently:true})!;
  const tracks:Track[]=[], rows:{id:string;point:Box}[][]=[];
  const response=await fetch("/hawkeye.onnx",{signal});
  if(!response.ok)throw Error("Cannot load the drone model. Please retry.");
  const checkpoint=new Uint8Array(await response.arrayBuffer());
  let session=await ort.InferenceSession.create(checkpoint,{executionProviders:["wasm"]});
  let usedDistantModel=false;
  const compact=document.createElement("canvas");
  compact.width=compact.height=640;
  const small=compact.getContext("2d",{willReadFrequently:true})!;
  small.imageSmoothingQuality="high";
  const frameTimes:number[]=[],audit:string[][]=[];
  const samples:Uint8Array[]=[];
  let firstTime=0,extraUntil=0,nextProbe=0;
  const spots:(ReturnType<typeof silhouettes>[number]|undefined)[]=[];
  const estimates=new Map<number,MotionEstimate>();
  const recovered:(TrackResult & {start:number})[]=[];
  async function predict(image:Uint8ClampedArray){
    const n=640*640,data=new Float32Array(3*n);
    for(let i=0;i<n;i++){
      data[i]=image[i*4]/255;data[n+i]=image[i*4+1]/255;data[2*n+i]=image[i*4+2]/255;
    }
    const predicted=await session.run({[session.inputNames[0]]:new ort.Tensor("float32",data,[1,3,640,640])});
    const output=predicted[session.outputNames[0]],raw=output.data as Float32Array,count=output.dims[2];
    const copy=raw.slice();
    output.dispose();
    return {raw:copy,count};
  }
  async function detect(image:Uint8ClampedArray,frame:number,packed:boolean,boxes:Box[]){
    const {raw,count}=await predict(image);
    const candidates:Box[]=[];
    for(let i=0;i<count;i++)if(raw[4*count+i]>=settings.confidenceThreshold){
      const u=raw[i],v=raw[count+i];
      const [cx,cy,side]=packed?views[Number(u>=320)+2*Number(v>=320)]:[320,320,640];
      const factor=side/640;
      const x=(u-cx)/factor+320,y=(v-cy)/factor+320;
      if(x<dx||x>=640-dx||y<dy||y>=640-dy)continue;
      candidates.push({frame,x,y,width:raw[2*count+i]/factor,height:raw[3*count+i]/factor,confidence:raw[4*count+i]});
    }
    for(const box of candidates.sort((a,b)=>b.confidence-a.confidence)){
      if(!boxes.some(b=>duplicate(b,box)))boxes.push(box);
    }
  }
  onStage?.("processing");
  try{
    for await(const sample of sink.samples()){
      const frame=rows.length;
      if(!frame)firstTime=sample.timestamp;
      const time=sample.timestamp-firstTime;
      try{
        signal?.throwIfAborted();
        ctx.fillStyle="#727272";ctx.fillRect(0,0,640,640);
        sample.draw(ctx,dx,dy,w*scale,h*scale);
      }finally{sample.close()}
      const seconds=time;
      frameTimes.push(seconds);
      const image=ctx.getImageData(0,0,640,640).data;
      if(samples.length<7&&seconds>=duration*(samples.length+1)/8)samples.push(gray(image));
      const isolatedSpots=silhouettes(image,dx,dy);
      spots.push(isolatedSpots.length===1?isolatedSpots[0]:undefined);
      const boxes:Box[]=[];
      await detect(image,frame,false,boxes);
      const full=boxes.length;
      // Probe for large close-ups twice a second. Keep the second scale
      // active only while it adds isolated, previously missed objects.
      if(seconds<=extraUntil||seconds>=nextProbe){
        small.fillStyle="#727272";small.fillRect(0,0,640,640);
        for(const [x,y,side] of views)small.drawImage(canvas,x-side/2,y-side/2,side,side);
        await detect(small.getImageData(0,0,640,640).data,frame,true,boxes);
        if(boxes.slice(full).some(b=>isolated(image,b)))extraUntil=seconds+.5;
        nextProbe=seconds+.5;
      }
      const current:typeof rows[number]=[];
      const matches=associate(tracks,boxes,time);
      audit.push([]);
      for(const [i,box] of boxes.entries()){
        let track=matches[i];
        if(!track){
          track={id:String(tracks.length+1),head:[],tail:[],detections:[],last:box,time,start:seconds,vx:0,vy:0,evidence:new TrackEvidence()};
          tracks.push(track);
        }
        updateMotion(track,box,time);
        const clean=track.evidence.observe(image,box,dx,dy);
        audit[frame].push([i<full?"full":"compact",clean?1:0].join(","));
        const feature=describe(ctx,box);
        if(feature){
          if(track.head.length<5&&frame-(track.detections[0]?.frame??frame)<10)track.head.push(feature);
          track.tail.push(feature);if(track.tail.length>5)track.tail.shift();
        }
        const point={...box,x:(box.x-dx)/scale,y:(box.y-dy)/scale,width:box.width/scale,height:box.height/scale};
        track.detections.push(point);current.push({point,id:track.id});
      }
      rows.push(current);
      onProgress?.(Math.min(99,Math.floor(100*time/duration)));
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    // A separate pass for tiny subjects. Never replace an existing track.
    if(rows.length&&!tracks.some(t=>t.evidence.confirmed(rows.length))){
      // Leave successful tracks untouched. Retry faint, sustained motion
      // only if the ordinary zoom pass could not confirm any track.
      for(const faint of [false,true]){
        if(recovered.length)break;
        let candidates=spots;
        if(faint){
          candidates=[];
          for await(const sample of sink.samples()){
            try{
              signal?.throwIfAborted();
              ctx.fillStyle="#727272";ctx.fillRect(0,0,640,640);
              sample.draw(ctx,dx,dy,w*scale,h*scale);
              const found=silhouettes(ctx.getImageData(0,0,640,640).data,dx,dy,true);
              candidates.push(found.length===1?found[0]:undefined);
            }finally{sample.close()}
          }
        }
        const segments=paths(candidates,frameTimes).filter(path=>!faint||
          frameTimes[path.at(-1)!.frame]-frameTimes[path[0].frame]>=1.5);
        if(!segments.length)continue;
        onStage?.("loading");
        // Only the final contrast pass uses the specialized classifier.
        // Keep the original session available if the checkpoint changes.
        if(faint) {
          try {
            const tuned=await distantModel(checkpoint);
            if(tuned) {
              const original=session;
              session=await ort.InferenceSession.create(tuned,{executionProviders:["wasm"]});
              usedDistantModel=true;
              await original.release();
            }
          } catch(error) {
            console.warn("Distant drone model unavailable",error);
          }
          signal?.throwIfAborted();
        }
        const hits=await inspectTiles(sink,small,segments,dx,dy,settings.confidenceThreshold,predict,signal,faint);
        for(const run of segments.flatMap(segment=>supportedRuns(segment,hits,frameTimes,faint))){
          const id=String(tracks.length+recovered.length+1);
          const detections:Box[]=[];
          for(const c of run){
            const frame=c.frame,b=hits.get(frame);
            if(b){
              const point={frame,x:(b.x-dx)/scale,y:(b.y-dy)/scale,width:b.width/scale,height:b.height/scale,confidence:b.confidence};
              detections.push(point);
              rows[frame].push({id,point});
              audit[frame].push(usedDistantModel?"contrast-v1,1":faint?"contrast,1":"zoom,1");
            }else{
              estimates.set(frame,{frame,id,x:(c.x-dx)/scale,y:(c.y-dy)/scale,
                width:(c.w+14)/scale,height:(c.h+10)/scale});
            }
          }
          recovered.push({id,detections,start:frameTimes[detections[0].frame]});
        }
      }
    }
  }finally{await session.release()}
  if(!rows.length)throw Error("No video frames decoded.");
  signal?.throwIfAborted();
  const regular=tracks.filter(t=>t.evidence.confirmed(rows.length));
  const confirmed=[...regular,...recovered];
  const ids=new Set(confirmed.map(t=>t.id));
  const links=match(regular);
  onStage?.("loading");
  const gaps=motionGaps(regular,frameTimes,scale);
  if(gaps.length&&samples.length===7){
    const bg=background(samples);
    const centers:Center[][]=rows.map(()=>[]);
    const needed=new Set<number>();
    for(const {left,right} of gaps){
      for(let j=left.point.frame+1;j<right.point.frame;j++)needed.add(j);
    }
    let i=0;
    for await(const sample of sink.samples()){
      try{
        signal?.throwIfAborted();
        if(i>gaps[gaps.length-1].right.point.frame)break;
        if(needed.has(i)){
          ctx.fillStyle="#727272";ctx.fillRect(0,0,640,640);
          sample.draw(ctx,dx,dy,w*scale,h*scale);
          const pixels=gray(ctx.getImageData(0,0,640,640).data);
          centers[i]=foreground(bg,pixels).map(p=>({x:(p.x-dx)/scale,y:(p.y-dy)/scale}));
        }
        i++;
      }finally{sample.close()}
    }
    for(const gap of gaps){
      const points=trace(gap,centers,frameTimes,scale);
      if(!points.length)continue;
      const a=gap.left.id,b=gap.right.id,id=links[a]??Number(a);
      if(a!==b){
        if(links[b]&&links[b]!==id)continue;
        for(const key in links)if(links[key]===Number(b))links[key]=id;
        links[b]=id;
      }
      for(const point of points)estimates.set(point.frame,{...point,id:String(id)});
    }
  }
  const {segment,display,reidLinks}=numberTracks(confirmed,links);
  const report=["frame,seconds,scale,isolated,center_x,center_y,width,height,confidence,raw_id,output_id"];
  for(const [i,row] of rows.entries()){
    if(!row.length&&!estimates.has(i))report.push([i,frameTimes[i],"none","","","","","","","",""].join(","));
    row.forEach(({id,point:p},j)=>report.push([i,frameTimes[i],audit[i][j],p.x,p.y,p.width,p.height,p.confidence,id,ids.has(id)?display(id):""].join(",")));
    const motion=estimates.get(i);
    if(motion)report.push([i,frameTimes[i],"motion","",motion.x,motion.y,motion.width,motion.height,"","",display(motion.id)].join(","));
    rows[i]=row.filter(r=>ids.has(r.id));
  }
  let annotatedVideoUrl:string|undefined;
  if(typeof VideoEncoder!=="undefined"&&confirmed.length){
    const target=new BufferTarget(),out=new Output({format:new WebMOutputFormat(),target});
    const view=document.createElement("canvas"),factor=Math.min(1,1280/Math.max(w,h));
    view.width=Math.round(w*factor);view.height=Math.round(h*factor);
    const draw=view.getContext("2d")!;
    const source=new CanvasSource(view,{codec:"vp8",bitrate:2000000});
    out.addVideoTrack(source);
    try{
      await out.start();
      let i=0,first=0;
      for await(const sample of sink.samples()){
        try{
          signal?.throwIfAborted();
          if(!i)first=sample.timestamp;
          sample.draw(draw,0,0,view.width,view.height);
          const motion=estimates.get(i);
          const overlays:{id:string;point:Box|MotionEstimate}[]=rows[i++].slice();
          if(motion)overlays.push({id:motion.id,point:motion});
          for(const {id,point:p} of overlays){
            const x=(p.x-p.width/2)*factor,y=(p.y-p.height/2)*factor;
            draw.strokeStyle=p===motion?"#ffcc66":"#4be6c1";draw.lineWidth=2;draw.strokeRect(x,y,p.width*factor,p.height*factor);
            draw.font="bold 15px sans-serif";
            const label=`ID ${display(id)}`;
            const left=Math.max(0,Math.min(x,view.width-draw.measureText(label).width-8)),top=Math.max(0,y-22);
            draw.fillStyle="#111";draw.fillRect(left,top,draw.measureText(label).width+8,22);
            draw.fillStyle="#fff";draw.fillText(label,left+4,top+16);
          }
          await source.add(sample.timestamp-first,sample.duration);
        }finally{sample.close()}
      }
      await out.finalize();
      signal?.throwIfAborted();
      annotatedVideoUrl=URL.createObjectURL(new Blob([target.buffer!],{type:"video/webm"}));
    }catch(error){await out.cancel().catch(()=>{});signal?.throwIfAborted();console.warn("WebM export unavailable",error)}
  }
  const csv=["frame,drone_id,center_x,center_y,width,height,confidence,reid_id,raw_id",...rows.flatMap(row=>row.map(({id,point:p})=>[p.frame,segment(id),p.x,p.y,p.width,p.height,p.confidence,display(id),id].join(",")))];
  const timestamp=new Date().toISOString(),threshold=settings.persistenceFrames;
  const status=(count:number)=>count>=threshold?"TRACK PERSISTENT":"SHORT TRACK";
  const primary=confirmed[0]?.detections.length;
  return {id:timestamp,videoName:video.name,processedAt:timestamp,frameCount:rows.length,analysisOptions:settings,
    usedDistantModel,frameTimes,motionEstimates:[...estimates.values()].map(p=>({...p,id:display(p.id)})),auditCsvUrl:URL.createObjectURL(new Blob([report.join("\n")],{type:"text/csv"})),
    annotatedVideoUrl,movementCsvUrl:URL.createObjectURL(new Blob([csv.join("\n")],{type:"text/csv"})),
    reidLinks,tracks:confirmed.map(({id,detections})=>({id:segment(id),rawId:id,detections})),
    assessment:primary?{status:status(primary),persistent:primary>=threshold,detectedFrames:primary,thresholdFrames:threshold}:undefined,
    events:confirmed.map(t=>({id:segment(t.id),segmentId:segment(t.id),timestamp,videoTime:t.start.toFixed(2)+" s",video:video.name,trackId:"Track "+display(t.id),
      confidence:t.detections.reduce((s,p)=>s+p.confidence,0)/t.detections.length,frames:t.detections.length,status:status(t.detections.length),verification:"Unreviewed",source:"analysis"}))};
}
