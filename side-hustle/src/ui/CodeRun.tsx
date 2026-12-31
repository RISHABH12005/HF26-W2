import {useEffect,useRef,useState} from "react";
import {Play,Square} from "lucide-react";
// Static, isolated frame code. User/model source is sent as message data, never inserted into srcdoc.
const frameSource=`<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
<script>
let started=false;
addEventListener('message',event=>{
 if(event.source!==parent||started||event.data?.kind!=='run'||typeof event.data.code!=='string'||event.data.code.length>16000)return;
 started=true;const token=event.data.token;let worker,url,timer,finished=false,lines=0,total=0;
 const emit=(kind,text)=>parent.postMessage({token,kind,text:String(text||'').slice(0,4000)},'*');
 function finish(text){if(finished)return;finished=true;clearTimeout(timer);worker?.terminate();if(url)URL.revokeObjectURL(url);emit('done',text);}
 const prefix=\`const __emit=(kind,text)=>postMessage({kind,text:String(text).slice(0,1000)});const __format=v=>{try{return typeof v==='string'?v:JSON.stringify(v)??String(v)}catch{return String(v)}};console.log=console.info=console.warn=console.error=(...values)=>__emit('line',values.map(__format).join(' '));\n(async()=>{\n\`;
 const suffix=\`\n})().then(()=>__emit('done','Finished'),e=>__emit('done','Error: '+String(e)));\`;
 try{url=URL.createObjectURL(new Blob([prefix,event.data.code,suffix],{type:'application/javascript'}));worker=new Worker(url);worker.onmessage=e=>{const msg=e.data;if(!msg||typeof msg.text!=='string')return;if(msg.kind==='done'){finish(msg.text);return;}if(msg.kind!=='line')return;lines++;total+=msg.text.length;if(lines>100||total>10000){finish('Output limit reached');return;}emit('line',msg.text);};worker.onerror=e=>{e.preventDefault();finish('Error: '+(e.message||'Cannot run this JavaScript.'));};timer=setTimeout(()=>finish('Stopped: execution time limit (2 seconds)'),2000);}catch(e){finish('Could not start the browser sandbox.');}
});
</script>`;
export function CodeRun({code}:{code:string}){
  const frame=useRef<HTMLIFrameElement>(null),timer=useRef<ReturnType<typeof setTimeout>>();
  const [token,setToken]=useState<string|null>(null),[lines,setLines]=useState<string[]>([]),[status,setStatus]=useState("");
  function stop(reason="Stopped"){clearTimeout(timer.current);setToken(null);setStatus(reason);}
  function start(){if(code.length>16000){setStatus("Code too long for the browser sandbox.");return;}setLines([]);setStatus("Running…");setToken(crypto.randomUUID());}
  useEffect(()=>{
    if(!token)return;
    function receive(event:MessageEvent){const d=event.data;if(event.source!==frame.current?.contentWindow||event.origin!=="null"||!d||d.token!==token||typeof d.text!=="string")return;
      if(d.kind==="line")setLines(current=>current.length>=100?current:[...current,d.text.slice(0,1000)]);else if(d.kind==="done")stop(d.text.slice(0,150));}
    window.addEventListener("message",receive);timer.current=setTimeout(()=>stop("Stopped: sandbox did not finish."),4000);
    return()=>{window.removeEventListener("message",receive);clearTimeout(timer.current);};
  },[token]);
  return <div className="code-run-panel"><button type="button" className="chat-action" onClick={()=>token?stop():start()} aria-label={token?"Stop code":"Run JavaScript"} title="Run JavaScript locally in a network-blocked, time-limited sandbox">{token?<Square size={14}/>:<Play size={14}/>}<span>{token?"Stop":"Run"}</span></button>{status&&<div className="code-run-output" aria-live="polite"><small>{status}</small>{lines.length>0&&<pre>{lines.join("\n")}</pre>}</div>}{token&&<iframe ref={frame} title="Isolated JavaScript runner" sandbox="allow-scripts" srcDoc={frameSource} hidden onLoad={()=>frame.current?.contentWindow?.postMessage({kind:"run",token,code},"*")}/>}</div>;
}
