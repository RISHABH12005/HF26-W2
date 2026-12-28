import {bridgeRequest, filePayload, type Source} from "./tools.ts";
import {readPdf} from "./readPdf.ts";

export type WebMode = "off" | "website" | "search" | "wikipedia";

export function webPayload(mode: WebMode, text: string) {
  if (mode === "off") return;
  if (mode !== "website") {
    if (text.length > 300) throw Error("Use up to 300 characters for web search.");
    return {kind:mode, query:text};
  }
  const links = text.match(/https?:\/\/[^\s<>"']+/gi) || [];
  if (links.length !== 1) throw Error("Paste one public link or turn off Read link.");
  const url = new URL(links[0].replace(/[.,!?]+$/, ""));
  if (url.protocol !== "https:") throw Error("Use a public HTTPS link.");
  url.hash="";
  if (url.username || url.password) throw Error("Remove credentials from the link.");
  return {kind:url.hostname === "github.com" ? "github" : "website", url:url.href};
}

function videoReady(video: HTMLVideoElement, event:string) {
  return new Promise<void>((resolve,reject)=>{
    const timer=setTimeout(fail,15000);
    function clean(){
      clearTimeout(timer);
      video.removeEventListener(event,done);
      video.removeEventListener("error",fail);
    }
    function done(){clean();resolve();}
    function fail(){clean();reject(Error("Cannot decode this video. Try WebM, MP4 or a caption file."));}
    video.addEventListener(event,done);
    video.addEventListener("error",fail);
  });
}

async function frames(file:File, extract:(frame:File)=>Promise<Source>, signal:AbortSignal){
  const video=document.createElement("video");
  video.muted=true;
  video.playsInline=true;
  const url=URL.createObjectURL(file);
  try {
    video.src=url;
    await videoReady(video,"loadedmetadata");
    if(!Number.isFinite(video.duration)||video.duration<=0||!video.videoWidth) throw Error("Choose a seekable video.");
    const canvas=document.createElement("canvas");
    const scale=Math.min(1,1280/Math.max(video.videoWidth,video.videoHeight));
    canvas.width=Math.round(video.videoWidth*scale);
    canvas.height=Math.round(video.videoHeight*scale);
    const ctx=canvas.getContext("2d");
    if(!ctx)throw Error("Frame capture unavailable.");
    const lines:string[]=[];
    let truncated=false;
    for(const fraction of [0.1,0.5,0.9]){
      signal.throwIfAborted();
      video.currentTime=video.duration*fraction;
      await videoReady(video,"seeked");
      ctx.drawImage(video,0,0,canvas.width,canvas.height);
      const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/jpeg",0.9));
      if(!blob)throw Error("Frame capture failed.");
      try {
        const result=await extract(new File([blob],"frame.jpg",{type:"image/jpeg"}));
        lines.push(video.currentTime.toFixed(2)+"s: "+result.text.slice(0,10000));
        truncated ||= result.truncated || result.text.length>10000;
      } catch(error){
        if(!(error instanceof Error && error.message.startsWith("No readable text")))throw error;
      }
    }
    if(!lines.length)throw Error("No text in sampled frames. Choose a local vision model or attach captions.");
    return {text:lines.join("\n"),truncated};
  } finally {
    video.removeAttribute("src");video.load();URL.revokeObjectURL(url);
  }
}

export async function attachment(file:File, token:string, vision:string, signal:AbortSignal):Promise<Source>{
  const base={id:crypto.randomUUID(),kind:"file" as const,label:file.name};
  const extract=async (item:File):Promise<Source>=>bridgeRequest("extract",token,{
    ...await filePayload(item),visionModel:vision.trim()
  },fetch,signal);
  if(/\.pdf$/i.test(file.name)){
    try{return await readPdf(file);}
    catch(error){
      if(!(error instanceof Error && error.message.startsWith("No text found")))throw error;
      if(!token)throw Error("Scanned PDF needs the local companion and Tesseract.");
    }
  }
  if(/\.(txt|md|csv|json|xml|ya?ml|log|py|js|ts|tsx|html|css|java|c|cpp|rs|go|sql|srt|vtt)$/i.test(file.name)){
    if(file.size>10000000)throw Error("Choose a file up to 10 MB.");
    const text=(await file.text()).trim();
    if(!text||text.includes("\0"))throw Error("Choose a readable UTF-8 document.");
    return {...base,text:text.slice(0,60000),truncated:text.length>60000};
  }
  const method=vision.trim()?"local vision":"OCR";
  if(file.type.startsWith("video/")||/\.(mp4|webm|mov|m4v)$/i.test(file.name)){
    if(!token)throw Error("Video frames need the companion. You can attach SRT or VTT captions directly.");
    return {...base,label:method+" · sampled frames only · "+file.name,...await frames(file,extract,signal)};
  }
  if(!/\.(pdf|docx|png|jpe?g|webp|bmp|tiff?)$/i.test(file.name))throw Error("Choose PDF, DOCX, text, captions, image or video.");
  const result=await extract(file);
  return {...result,id:base.id,label:(/\.docx$/i.test(file.name)?"DOCX":/\.pdf$/i.test(file.name)?"PDF":method)+" · "+file.name};
}
