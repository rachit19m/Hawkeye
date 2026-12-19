import * as ort from "onnxruntime-web/wasm";
import wasm from "../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url";
import mjs from "../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url";
import {Input, BlobSource, ALL_FORMATS, VideoSampleSink, Output, WebMOutputFormat, BufferTarget, CanvasSource} from "mediabunny";
import type {AnalysisRequest, AnalysisResult, DetectionPoint, TrackResult} from "./analysis";

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = {wasm:new URL(wasm,location.href).href,mjs:new URL(mjs,location.href).href};
type Box = DetectionPoint & {width:number; height:number};
type Feature = {p:Float32Array; color:number[]; box:Box};
type Track = TrackResult & {head:Feature[]; tail:Feature[]; last:Box; time:number; start:number};

function overlap(a:Box,b:Box) {
  const span=(x:number,w:number,y:number,h:number)=>Math.max(0,Math.min(x+w/2,y+h/2)-Math.max(x-w/2,y-h/2));
  const area=span(a.x,a.width,b.x,b.width)*span(a.y,a.height,b.y,b.height);
  return area/(a.width*a.height+b.width*b.height-area);
}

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
  const session=await ort.InferenceSession.create("/hawkeye.onnx",{executionProviders:["wasm"]});
  onStage?.("processing");
  try{
    for await(const sample of sink.samples()){
      const time=sample.timestamp, frame=rows.length;
      try{
        signal?.throwIfAborted();
        ctx.fillStyle="#727272";ctx.fillRect(0,0,640,640);
        sample.draw(ctx,dx,dy,w*scale,h*scale);
      }finally{sample.close()}
      const image=ctx.getImageData(0,0,640,640).data,n=640*640,data=new Float32Array(3*n);
      for(let i=0;i<n;i++){
        data[i]=image[i*4]/255;data[n+i]=image[i*4+1]/255;data[2*n+i]=image[i*4+2]/255;
      }
      const predicted=await session.run({[session.inputNames[0]]:new ort.Tensor("float32",data,[1,3,640,640])});
      const output=predicted[session.outputNames[0]],raw=output.data as Float32Array,count=output.dims[2];
      const boxes:Box[]=[];
      for(let i=0;i<count;i++)if(raw[4*count+i]>=settings.confidenceThreshold){
        boxes.push({frame,x:raw[i],y:raw[count+i],width:raw[2*count+i],height:raw[3*count+i],confidence:raw[4*count+i]});
      }
      output.dispose();
      const kept:Box[]=[],current:typeof rows[number]=[];
      for(const box of boxes.sort((a,b)=>b.confidence-a.confidence)){
        if(kept.some(b=>overlap(b,box)>.55))continue;
        kept.push(box);
        let best=.2,track:Track|undefined;
        for(const t of tracks){
          if(t.last.frame===frame||time-t.time>.45)continue;
          const score=overlap(t.last,box);
          if(score>best){track=t;best=score}
        }
        if(!track){
          track={id:String(tracks.length+1),head:[],tail:[],detections:[],last:box,time,start:time};
          tracks.push(track);
        }
        track.last=box;track.time=time;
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
  }finally{await session.release()}
  if(!rows.length)throw Error("No video frames decoded.");
  signal?.throwIfAborted();
  const links=match(tracks);
  onStage?.("loading");
  let annotatedVideoUrl:string|undefined;
  if(typeof VideoEncoder!=="undefined"&&tracks.length){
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
          for(const {id,point:p} of rows[i++]){
            const x=(p.x-p.width/2)*factor,y=(p.y-p.height/2)*factor;
            draw.strokeStyle="#4be6c1";draw.lineWidth=2;draw.strokeRect(x,y,p.width*factor,p.height*factor);
            draw.font="bold 15px sans-serif";
            const label=links[id]?`ID ${links[id]} · estimated (raw ${id})`:`ID ${id}`;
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
  const csv=["frame,drone_id,center_x,center_y,width,height,confidence,reid_id",...rows.flatMap(row=>row.map(({id,point:p})=>[p.frame,id,p.x,p.y,p.width,p.height,p.confidence,links[id]??id].join(",")))];
  const timestamp=new Date().toISOString(),threshold=settings.persistenceFrames;
  const status=(count:number)=>count>=threshold?"TRACK PERSISTENT":"SHORT TRACK";
  const primary=tracks[0]?.detections.length;
  return {id:timestamp,videoName:video.name,processedAt:timestamp,frameCount:rows.length,analysisOptions:settings,
    annotatedVideoUrl,movementCsvUrl:URL.createObjectURL(new Blob([csv.join("\n")],{type:"text/csv"})),
    reidLinks:links,tracks:tracks.map(({id,detections})=>({id,detections})),
    assessment:primary?{status:status(primary),persistent:primary>=threshold,detectedFrames:primary,thresholdFrames:threshold}:undefined,
    events:tracks.map(t=>({id:t.id,timestamp,videoTime:t.start.toFixed(2)+" s",video:video.name,trackId:"Track "+t.id,
      confidence:t.detections.reduce((s,p)=>s+p.confidence,0)/t.detections.length,frames:t.detections.length,status:status(t.detections.length),verification:"Unreviewed",source:"analysis"}))};
}
