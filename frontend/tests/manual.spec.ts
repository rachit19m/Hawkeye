import {test,expect} from "@playwright/test";

test("manual observations persist separately from empty detector output",async({page})=>{
  await page.route("**/upload",r=>r.fulfill({json:{saved_as:"fixture.webm"}}));
  await page.route("**/process/fixture.webm",r=>r.fulfill({json:{status:"completed",frames_processed:10,tracks:[]}}));
  await page.goto("/");
  const click=(name:string)=>page.getByRole("button",{name,exact:true}).click();
  await click("Analyze video");
  const data=await page.evaluate(async()=>{
    const c=document.createElement("canvas");
    c.width=320;c.height=180;
    const ctx=c.getContext("2d")!;
    const stream=c.captureStream(10);
    const recorder=new MediaRecorder(stream,{mimeType:"video/webm;codecs=vp8"});
    const chunks:Blob[]=[];
    recorder.ondataavailable=e=>chunks.push(e.data);
    const done=new Promise<void>(resolve=>recorder.onstop=()=>resolve());
    recorder.start();
    for(let i=0;i<10;i++){
      ctx.fillRect(i*4,10,12,12);
      await new Promise(resolve=>setTimeout(resolve,110));
    }
    recorder.stop();await done;
    stream.getTracks().forEach(t=>t.stop());
    return Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()));
  });
  await page.locator("input[type=file]").setInputFiles({name:"fixture.webm",mimeType:"video/webm",buffer:Buffer.from(data)});
  await page.locator("video").evaluate(async(v:HTMLVideoElement)=>{await v.play();v.pause()});
  await click("Start analysis");
  await click("Mark current frame");
  const canvas=page.getByLabel("Select position in paused frame");
  await canvas.click({position:{x:55,y:55}});
  await canvas.press("ArrowRight");
  await click("Save point");
  await expect(page.getByText("Manual observations (1)")).toBeVisible();
  await page.reload();
  await expect(page.locator(".metric strong")).toHaveText(["1","0","10","—"]);
  await click("View history");
  await expect(page.getByText("Manual observations (1)")).toBeVisible();
  const download=page.waitForEvent("download");
  await click("Export manual CSV");
  expect((await download).suggestedFilename()).toBe("manual-observations.csv");
});
