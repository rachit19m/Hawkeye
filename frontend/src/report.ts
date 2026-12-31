import type { AnalysisResult } from "./services/analysis"

export function metrics(r: AnalysisResult) {
  const frames = new Set<number>()
  let sum = 0, n = 0
  for (const t of r.tracks) for (const p of t.detections) {
    frames.add(p.frame)
    sum += p.confidence
    n++
  }
  const estimated = new Set(r.motionEstimates?.map(p=>p.frame))
  for (const f of frames) estimated.delete(f)
  return {
    "Processed frames":r.frameCount,
    "Raw tracks":r.tracks.length,
    "Frames with detections":frames.size,
    "Motion only":estimated.size,
    "Mean confidence":n?(100*sum/n).toFixed(1)+"%":"-",
    "Confidence threshold":Math.round(r.analysisOptions.confidenceThreshold*100)+"%",
    "Persistence threshold":r.analysisOptions.persistenceFrames+" frames"
  }
}

// Browser-only, text-based PDF. Use standard fonts and ASCII PDF operators so
// byte offsets remain exact. User text is encoded as a hex string, never parsed.
export function report(r: AnalysisResult) {
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>"]
  const pages:string[]=[]
  const rows=18
  const total=Math.max(1,Math.ceil(r.tracks.length/rows))
  const stats=metrics(r)
  const blue="0.12 0.33 0.89",ink="0.05 0.10 0.18",soft="0.30 0.37 0.46"
  for(let page=0;page<total;page++){
    let body=""
    function label(x:number,y:number,str:string|number,size=10,bold=false,color=ink) {
      const hex=Array.from(String(str),c=>(/^[ -~]$/.test(c)?c.charCodeAt(0):63).toString(16)).join("")
      body+=`BT ${color} rg /F${bold?2:1} ${size} Tf ${x} ${842-y} Td <${hex}> Tj ET\n`
    }
    function line(y:number){body+=`0.86 0.89 0.93 RG 0.5 w 40 ${842-y} m 555 ${842-y} l S\n`}
    label(40,45,"HAWKEYE    /    VIDEO ANALYSIS",11,true,blue)
    label(476,45,`Page ${page+1} of ${total}`,10,false,soft)
    label(40,89,"Drone tracking report",27,true)
    label(40,115,r.videoName.slice(0,77),11,true)
    label(40,134,new Date(r.processedAt).toUTCString(),10,false,soft)
    line(149)
    Object.entries(stats).forEach(([key,v],i)=>{
      const x=40+i%4*131,y=173+Math.floor(i/4)*48
      label(x,y,key,9,false,soft)
      label(x,y+18,v,14,true)
    })
    line(254)
    label(40,288,"Track observations",16,true)
    const cols=[40,130,222,316,417,500]
    ;["Raw ID","Display ID","First frame","Last frame","Detections","Mean conf."].forEach((h,i)=>label(cols[i],313,h,9,true,blue))
    line(323)
    if(!r.tracks.length) label(40,350,"No confirmed detections in this recording.")
    r.tracks.slice(page*rows,(page+1)*rows).forEach(({id,rawId,detections:d},i)=>{
      const conf=d.length?(100*d.reduce((a,b)=>a+b.confidence,0)/d.length).toFixed(1)+"%":"-"
      ;[rawId??id,r.reidLinks?.[id]??id,d[0]?.frame??"-",d.at(-1)?.frame??"-",d.length,conf].forEach((v,j)=>label(cols[j],340+21*i,String(v).slice(0,12)))
      line(347+21*i)
    })
    label(40,748,"Reading this report",11,true)
    label(40,767,"Frame numbers start at zero. Display IDs use automatic links from the original analysis.",10,false,soft)
    label(40,783,"Motion estimates are excluded from detection counts and confidence. An ID match is an estimate.",10,false,soft)
    label(40,799,"Persistence describes visibility in the recording. It cannot establish a payload or intent.",10,false,soft)
    const id=objects.length+1
    pages.push(id+" 0 R")
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${id+1} 0 R >>`,`<< /Length ${body.length} >>\nstream\n${body}endstream`)
  }
  objects[1]=`<< /Type /Pages /Kids [${pages.join(" ")}] /Count ${pages.length} >>`
  let pdf="%PDF-1.4\n",index="0000000000 65535 f \n"
  objects.forEach((obj,i)=>{
    index+=String(pdf.length).padStart(10,"0")+" 00000 n \n"
    pdf+=`${i+1} 0 obj\n${obj}\nendobj\n`
  })
  pdf+=`xref\n0 ${objects.length+1}\n${index}trailer\n<< /Root 1 0 R /Size ${objects.length+1} >>\nstartxref\n${pdf.length}\n%%EOF\n`
  const a=document.createElement("a")
  a.href=URL.createObjectURL(new Blob([pdf],{type:"application/pdf"}))
  a.download=r.videoName.replace(/\.[^.]+$/,"")+"-hawkeye.pdf"
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
