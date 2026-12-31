import {bridgeRequest, type Source} from "./tools.ts";
import type { WebMode } from "./attachments.ts";

export type PublicPayload = {kind:"search"|"wikipedia";query:string}|{kind:"github"|"website"|"crawl";url:string};
type SourceData = Omit<Source,"id">;
const MAX_RESPONSE=2_000_000;
const MAX_TEXT=60_000;
const segment=/^[A-Za-z0-9_.-]+$/;
const safeSegment=(part:string)=>segment.test(part)&&part!=="."&&part!=="..";

async function json(url:string, fetcher:typeof fetch, signal?:AbortSignal):Promise<any>{
  const timeout=AbortSignal.timeout(15_000);
  let response:Response;
  try{response=await fetcher(url,{
    method:"GET",credentials:"omit",cache:"no-store",redirect:"error",
    headers:{Accept:"application/json"},signal:signal?AbortSignal.any([timeout,signal]):timeout
  });}catch(error){
    signal?.throwIfAborted();
    throw Error(timeout.aborted?"Public source timed out. Try again.":"Public source unavailable. Check internet access and retry.");
  }
  if(!response.ok)throw Error("Public source returned HTTP "+response.status+". Try again later.");
  if(Number(response.headers.get("content-length"))>MAX_RESPONSE)throw Error("Public source exceeds the size limit.");
  if(!response.body)throw Error("Public source returned no data.");
  const reader=response.body.getReader();
  const decoder=new TextDecoder();
  let length=0,text="";
  try{
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      length+=value.byteLength;
      if(length>MAX_RESPONSE)throw Error("Public source exceeds the size limit.");
      text+=decoder.decode(value,{stream:true});
    }
    text+=decoder.decode();
    return JSON.parse(text);
  }finally{await reader.cancel().catch(()=>{});}
}

function snippet(raw:unknown){
  return typeof raw==="string"?raw.replace(/<[^>]*>/g,"").replace(/&(?:amp|lt|gt|quot|apos|#39|#x27);/gi,
    m=>({"&amp;":"&","&lt;":"<","&gt;":">","&quot;":'"',"&apos;":"'","&#39;":"'","&#x27;":"'"} as Record<string,string>)[m.toLowerCase()]||m).replace(/\s+/g," ").trim().slice(0,500):"";
}
function data(kind:Source["kind"],label:string,text:string):SourceData {
  if(!text.trim())throw Error("No readable public text found.");
  return {kind,label,text:text.slice(0,MAX_TEXT),truncated:text.length>MAX_TEXT};
}
/** Only explicit Wikipedia searches or public github.com reads use direct CORS.
 * Queries go to the selected public service, never with model/API credentials.
 * General website reads and web search still use the bounded local companion.
 */
export function companionRequired(payload:PublicPayload){
  return payload.kind==="search"||payload.kind==="website"||payload.kind==="crawl";
}
export async function readPublicSource(payload:PublicPayload,token:string,signal?:AbortSignal,fetcher:typeof fetch=fetch):Promise<SourceData>{
  if(companionRequired(payload))return bridgeRequest("extract",token,payload,fetcher,signal);
  if(payload.kind==="wikipedia"){
    const query=payload.query.trim();
    if(!query||query.length>300)throw Error("Enter a search query of 1–300 characters.");
    const params=new URLSearchParams({action:"query",list:"search",srsearch:query,srlimit:"5",format:"json",origin:"*"});
    const raw=await json("https://en.wikipedia.org/w/api.php?"+params,fetcher,signal);
    const rows=Array.isArray(raw?.query?.search)?raw.query.search:[];
    const results=rows.filter((row:any)=>Number.isSafeInteger(row?.pageid)&&row.pageid>0&&typeof row.title==="string").slice(0,5)
      .map((row:any)=>[snippet(row.title),"https://en.wikipedia.org/?curid="+row.pageid,snippet(row.snippet)].join("\n"));
    if(!results.length)throw Error("No usable Wikipedia results. Try another query.");
    return data("website","Wikipedia: "+query.slice(0,90),results.join("\n\n"));
  }
  if(payload.kind!=="github")throw Error("Choose a supported public source.");
  const url=new URL(payload.url);
  if(url.protocol!=="https:"||url.hostname!=="github.com"||url.port||url.username||url.password||url.search||url.hash)
    throw Error("Use a public HTTPS GitHub repository or file link without query parameters.");
  const parts=url.pathname.replace(/^\/+|\/+$/g,"").split("/").map(decodeURIComponent);
  if(parts.length<2||!parts.slice(0,2).every(safeSegment))throw Error("Use a GitHub owner/repository link.");
  const base="https://api.github.com/repos/"+parts.slice(0,2).map(encodeURIComponent).join("/");
  function decoded(entry:any){
    if(entry?.encoding!=="base64"||entry?.type!=="file"||typeof entry.content!=="string")throw Error("Only small public text files are supported.");
    const bytes=Uint8Array.from(atob(entry.content.replace(/\s+/g,"")),c=>c.charCodeAt(0));
    const text=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
    if(text.includes("\0"))throw Error("This GitHub file is not a text file.");
    return text;
  }
  if(parts.length>2){
    if(parts.length<5||parts[2]!=="blob"||!safeSegment(parts[3])||parts.slice(4).some(p=>!p||p==="."||p===".."||p.includes("/")||p.includes("\\")))
      throw Error("Use a repository root or file URL with a simple branch name.");
    const raw=await json(base+"/contents/"+parts.slice(4).map(encodeURIComponent).join("/")+"?"+new URLSearchParams({ref:parts[3]}),fetcher,signal);
    return data("github",url.href,decoded(raw));
  }
  const [repo,listing]=await Promise.all([json(base,fetcher,signal),json(base+"/contents",fetcher,signal)]);
  if(typeof repo?.full_name!=="string"||!Array.isArray(listing))throw Error("GitHub returned an unexpected public repository response.");
  let text=repo.full_name+"\n"+(repo.description||"")+"\nDefault branch: "+(repo.default_branch||"")+"\nRoot entries:\n";
  text+=listing.slice(0,200).map((entry:any)=>String(entry.type)+": "+String(entry.path)).join("\n");
  try{text+="\n\nREADME:\n"+decoded(await json(base+"/readme",fetcher,signal));}
  catch(e){signal?.throwIfAborted();text+="\n\nREADME unavailable.";}
  return data("github",url.href,text);
}

export function webModeName(mode:WebMode){
  return mode==="website"?"Read link":mode==="search"?"DuckDuckGo":mode==="wikipedia"?"Wikipedia":"";
}
