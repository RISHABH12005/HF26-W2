import { useState } from "react";
import { Paperclip, Plus, Mic, Globe, Link, LoaderCircle } from "lucide-react";
import "./tool-sections.css";
import { VoiceTools, type Conversation } from "./VoiceTools";
import { bridgeRequest, type Source } from "./tools";
import type { WebMode } from "./attachments";

export type ComposerTools = {
  open:()=>void; files:(files:File[])=>void; active:string; reading:boolean;
};

export function ToolsButton({tools}:{tools:ComposerTools}){
  return <button type="button" className="welcome-command quick-tools" aria-label="Attachments and tools"
    title={tools.active || "Tools · attach or drop files"} aria-haspopup="dialog"
    data-active={!!tools.active} aria-description={tools.active||undefined} onClick={tools.open}>
    {tools.reading?<LoaderCircle className="term-spin" size={17}/>:tools.active==="Read link"?<Link size={17}/>:["DuckDuckGo","Wikipedia"].includes(tools.active)?<Globe size={17}/>:<Plus size={20}/>}
  </button>;
}

export function fileEvents(tools:ComposerTools){
  return {
    onDragOver(e:React.DragEvent){
      if(e.dataTransfer.types.includes("Files"))e.preventDefault();
    },
    onDrop(e:React.DragEvent){
      if(!e.dataTransfer.files.length)return;
      e.preventDefault();e.stopPropagation();tools.files([...e.dataTransfer.files]);
    },
    onPaste(e:React.ClipboardEvent){
      if(!e.clipboardData.files.length)return;
      e.preventDefault();tools.files([...e.clipboardData.files]);
    }
  };
}

export function ToolsPanel({quickVoice, token, setToken, sources, setSources, reply, insert, conversation,
  web,setWeb,vision,setVision,attach,reading,cancelReading,voice,close}: {
  quickVoice:boolean; conversation:Conversation; reply:string; insert:(text:string)=>void;
  token:string; setToken:(value:string)=>void; sources:Source[]; setSources:(value:Source[])=>void;
  web:WebMode; setWeb:(value:WebMode)=>void; vision:string; setVision:(value:string)=>void;
  attach:(files:File[],archive?:boolean)=>void; reading:boolean;cancelReading:()=>void;voice:()=>void; close:()=>void;
}){
  const [archive,setArchive]=useState(false);
  const [connected,setConnected]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function run(){
    setBusy(true);setError("");setConnected(false);
    try{await bridgeRequest("health",token,{});setConnected(true);}
    catch(e){setError(e instanceof Error?e.message:"Connection failed.");}
    finally{setBusy(false);}
  }
  if(reading)return <div className="term-settings source-tools tool-switches"><small role="status"><LoaderCircle className="term-spin" size={16}/> Reading attachments…</small><button className="tool-action" type="button" onClick={cancelReading}>Cancel reading</button></div>;
  if(quickVoice)return <div className="term-settings source-tools"><VoiceTools conversation={conversation} reply={reply} insert={insert}/></div>;
  const search=web==="search"||web==="wikipedia";
  return <div className="term-settings source-tools tool-switches">
    <label className="tool-action"><Paperclip size={16}/>Attach files
      <input type="file" multiple aria-label="Choose attachments" accept=".pdf,.docx,.pptx,.txt,.md,.csv,.json,.xml,.yaml,.yml,.log,.py,.js,.ts,.tsx,.html,.css,.java,.c,.cpp,.rs,.go,.sql,.srt,.vtt,image/png,image/jpeg,image/webp,image/bmp,image/tiff,video/mp4,video/webm,video/quicktime" disabled={sources.length>=6} onChange={e=>{
        const files=[...(e.target.files||[])];if(files.length){close();attach(files,archive);}
      }}/>
    </label>
    <button type="button" className="tool-action" onClick={voice}><Mic size={16}/>Voice options</button>
    <label className="mini-switch">Read pasted link<input type="checkbox" role="switch" checked={web==="website"} onChange={e=>setWeb(e.target.checked?"website":"off")}/></label>
    <label className="mini-switch">Web search<input type="checkbox" role="switch" checked={search} onChange={e=>setWeb(e.target.checked?"wikipedia":"off")}/></label>
    {search&&<select aria-label="Search provider" value={web} onChange={e=>setWeb(e.target.value as WebMode)}>
      <option value="wikipedia">Wikipedia</option><option value="search">DuckDuckGo</option>
    </select>}
    <small>{search?"Your next message is sent as a query to the selected public search service.":web==="website"?"Public GitHub is read directly. Other HTTPS websites need the local companion. Paste one link with your question.":"Drop files or paste images into chat. PDF, DOCX/PPTX, text and captions are processed locally."} Remote models receive excerpts on Send.</small>
    <details className="tool-section" >
      <summary>Local companion{connected?" · Connected":""}</summary>
      <small>Required for DuckDuckGo, general websites, scanned PDFs, images and video. Wikipedia and public GitHub work directly. OCR reads text; a local vision model adds descriptions. Video reads 3 sampled frames. Attach authorized captions separately.</small>
      <label>Ollama vision model<input placeholder="Blank for OCR" value={vision} onChange={e=>setVision(e.target.value)}/></label>
    <details className="provider-help"><summary>Start the local companion</summary>
      <p>Clone the repository and open its side-hustle folder. Install Python 3.11+, Tesseract (for images and scanned PDFs), and run:</p>
      <code>python -m pip install -r companion/requirements.txt</code>
      <code>{`python companion/bridge.py --origin "${window.location.origin}"`}</code>
      <p>Copy the session token from the terminal. Keep it open and allow local-network access in the browser. Do not expose the companion to the internet.</p>
    </details>
    <label><input type="checkbox" checked={archive} onChange={e=>setArchive(e.target.checked)}/>Also copy originals from Attach files to the unencrypted attachments folder</label>
    <label>Companion session token<input type="password" autoComplete="off" disabled={busy} value={token} onChange={e => { setToken(e.target.value); setConnected(false); }} placeholder="Paste token from your terminal" /></label>
    <button type="button" className="term-settings-connect" disabled={busy || !token.trim()} onClick={() => void run()}>{busy ? "Working…" : "Test connection"}</button>

    </details>
    {error&&<small role="alert">{error}</small>}
    {sources.length>0&&<div className="provider-heading"><strong>Attached · {sources.length}/6</strong><button type="button" onClick={()=>setSources([])}>Clear all</button></div>}
    {sources.map(s=><details key={s.id} className="tool-section">
      <summary>{s.label}{s.truncated?" · truncated":""}</summary>
      <button type="button" onClick={()=>setSources(sources.filter(x=>x.id!==s.id))}>Remove</button>
      <pre>{s.text.slice(0,4000)}</pre>
    </details>)}
    <div className="term-settings-actions"><button type="button" className="term-settings-connect" onClick={close}>Done</button></div>
  </div>;
}
