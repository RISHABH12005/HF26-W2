import {bridgeRequest, filePayload, type Source} from "./tools.ts";
import {readPdf} from "./readPdf.ts";
import {readOffice} from "./readOffice.ts";
import type { PublicPayload } from "./public-sources.ts";

export type WebMode = "off" | "website" | "search" | "wikipedia";

export function webPayload(mode: WebMode, text: string):PublicPayload|undefined {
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

function videoReady(video: HTMLVideoElement, event:string, signal:AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve,reject)=>{
    const timer=setTimeout(fail,15000);
    function clean(){
      clearTimeout(timer);
      video.removeEventListener(event,done);
      video.removeEventListener("error",fail);
      signal.removeEventListener("abort",abort);
    }
    function done(){clean();resolve();}
    function fail(){clean();reject(Error("Cannot decode this video. Try WebM, MP4 or a caption file."));}
    function abort(){clean();reject(signal.reason);}
    video.addEventListener(event,done,{once:true});
    video.addEventListener("error",fail,{once:true});
    signal.addEventListener("abort",abort,{once:true});
  });
}

async function frames(file:File, extract:(frame:File)=>Promise<Source>, signal:AbortSignal){
  const video=document.createElement("video");
  video.muted=true;
  video.playsInline=true;
  video.preload="metadata";
  const url=URL.createObjectURL(file);
  try {
    const metadata=videoReady(video,"loadedmetadata",signal);
    video.src=url;
    await metadata;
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
      const seeked=videoReady(video,"seeked",signal);
      video.currentTime=video.duration*fraction;
      await seeked;
      signal.throwIfAborted();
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
  signal.throwIfAborted();
  const base={id:crypto.randomUUID(),kind:"file" as const,label:file.name};
  const extract=async (item:File):Promise<Source>=>bridgeRequest("extract",token,{
    ...await filePayload(item),visionModel:vision.trim()
  },fetch,signal);
  if(/\.(docx|pptx|xlsx)$/i.test(file.name))return readOffice(file,signal);
  if(/\.pdf$/i.test(file.name)){
    try{return await readPdf(file,signal);}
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
    if(file.size>200_000_000)throw Error("Choose a video up to 200 MB for local frame sampling.");
    return {...base,label:method+" · sampled frames only · "+file.name,...await frames(file,extract,signal)};
  }
  if(!/\.(pdf|docx|png|jpe?g|webp|bmp|tiff?)$/i.test(file.name))throw Error("Choose PDF, DOCX, PPTX, XLSX, UTF-8 text, captions, image or video.");
  if(!token)throw Error("Image and scanned PDF reading requires the local companion. Open /tools → Local companion.");
  const result=await extract(file);
  return {...result,id:base.id,label:(/\.docx$/i.test(file.name)?"DOCX":/\.pdf$/i.test(file.name)?"PDF":method)+" · "+file.name};
}

/** Read independent files in order, retain successes, report individual errors.
 * Cancellation still rejects the whole batch before application state is committed.
 */
export async function readAttachmentBatch(files:File[],token:string,vision:string,signal:AbortSignal,read=attachment){
  const attached:{file:File;source:Source}[]=[],failures:string[]=[];
  for(const file of files){
    signal.throwIfAborted();
    try{const source=await read(file,token,vision,signal);signal.throwIfAborted();attached.push({file,source});}
    catch(e){signal.throwIfAborted();failures.push(file.name+": "+(e instanceof Error?e.message:"Attachment failed."));}
  }
  return {attached,failures};
}

/** Folder selections are one bounded reference, not wholesale uploads. Relative
 * filenames only, a capped inventory, readable excerpts, unsupported entries
 * reported; originals are not written to disk or sent to a remote model. */
export async function folderAttachment(entries:import("./workspace-import.ts").ImportEntry[],token:string,vision:string,signal:AbortSignal,read=attachment){
  const files=entries.filter((e):e is {path:string;file:File}=>!!e.file);
  if(!files.length)throw Error("This folder contains no files.");
  if(entries.length>250 || files.reduce((n,e)=>n+e.file.size,0)>100*1024*1024)throw Error("Choose up to 250 entries and 100 MiB per folder.");
  const names=files.map(e=>e.path.replace(/[\r\n]/g," ").slice(0,240));
  const root=names[0].split("/")[0];
  let body="Selected folder: "+root+"\nFile inventory ("+files.length+"): \n"+names.join("\n");
  let readable=0, failures=0, omitted=0, truncated=false;
  // Read bounded excerpts from at most twelve files, prioritizing documents and code.
  const relevant=files.filter(e=>/\.(txt|md|csv|json|xml|ya?ml|log|py|js|ts|tsx|html|css|java|c|cpp|rs|go|sql|srt|vtt|pdf|docx|pptx|xlsx|png|jpe?g|webp|bmp|tiff?)$/i.test(e.file.name));
  for(const entry of relevant.slice(0,12)){
    signal.throwIfAborted();
    try{
      const source=await read(entry.file,token,vision,signal);signal.throwIfAborted();
      const excerpt=source.text.slice(0,4500);
      body+="\n\n--- "+entry.path.replace(/[\r\n]/g," ").slice(0,240)+" ---\n"+excerpt;
      readable++;truncated ||= source.truncated||source.text.length>4500;
    }catch(e){signal.throwIfAborted();failures++;}
    if(body.length>=60_000)break;
  }
  omitted=files.length-readable-failures;
  body+="\n\n"+readable+" files read; "+failures+" unavailable; "+omitted+" not read (unsupported type or bounded excerpt limit).";
  return {id:crypto.randomUUID(),kind:"file" as const,label:"Folder · "+root,text:body.slice(0,60000),truncated:truncated||omitted>0||failures>0||body.length>60000};
}
