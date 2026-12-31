import { useState } from "react";
import "./tool-sections.css";
import { bridgeRequest, type Source } from "./tools";

// Advanced setup remains available under /tools (Alt+6), not in the + button.
export function ToolsPanel({token,setToken,sources,setSources,vision,setVision,
  lang,setLang,online,setOnline,close}:{
  token:string;setToken:(value:string)=>void;sources:Source[];setSources:(value:Source[])=>void;
  vision:string;setVision:(value:string)=>void;lang:string;setLang:(v:string)=>void;
  online:boolean;setOnline:(v:boolean)=>void;close:()=>void;
}){
  const [connected,setConnected]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
  async function run(){
    setBusy(true);setError("");setConnected(false);
    try{await bridgeRequest("health",token,{});setConnected(true);}
    catch(e){setError(e instanceof Error?e.message:"Connection failed.");}
    finally{setBusy(false);}
  }
  return <div className="term-settings source-tools tool-switches">
    <small>Tools are selected automatically when you send a question or a link. Use + to attach a file, or the folder icon / drag & drop for folders. No web request is made while typing.</small>
    <details className="tool-section">
      <summary>Local companion{connected?" · Connected":""}</summary>
      <small>Required for DuckDuckGo, general HTTPS websites, scanned PDFs, images and sampled video frames. Wikipedia and public GitHub work directly. OCR reads text; a configured local vision model can describe frames. Attach authorized captions separately for dialogue.</small>
      <label>Ollama vision model<input placeholder="Blank for OCR" value={vision} onChange={e=>setVision(e.target.value)}/></label>
      <details className="provider-help"><summary>Start the local companion</summary>
        <p>Clone the repository and open its side-hustle folder. Install Python 3.11+, Tesseract (for images and scanned PDFs), and run:</p>
        <code>python -m pip install -r companion/requirements.txt</code>
        <code>{`python companion/bridge.py --origin "${window.location.origin}"`}</code>
        <p>Enter your companion's session token once after unlocking. Keep the terminal open. Allow browser local-network access when prompted. Do not expose the companion to the internet.</p>
      </details>
      <label>Companion session token<input type="password" autoComplete="off" disabled={busy} value={token} onChange={e=>{setToken(e.target.value);setConnected(false);}} placeholder="Paste token from your terminal"/></label>
      <button type="button" className="term-settings-connect" disabled={busy||!token.trim()} onClick={()=>void run()}>{busy?"Working…":"Test connection"}</button>
    </details>
    {error&&<small role="alert">{error}</small>}
    <details className="tool-section">
      <summary>Speech preferences</summary>
      <label>Language<select value={lang} onChange={e=>setLang(e.target.value)}><option value="hi-IN">हिन्दी</option><option value="en-IN">English</option><option value="en-US">English (US)</option></select></label>
      <label><input type="checkbox" checked={online} onChange={e=>setOnline(e.target.checked)}/>Allow online recognition (microphone audio may leave device)</label>
      <small>Speech permission is controlled by your browser. Voice conversation plays the reply using an installed local device voice. If recognition is unavailable, device voice typing can insert text directly into the composer (Windows: Win+H).</small>
    </details>
    <details className="tool-section">
      <summary>Sources · {sources.filter(s=>s.kind==="file").length}/6 files · {sources.filter(s=>s.kind!=="file").length} web</summary>
      {sources.length>0&&<button type="button" onClick={()=>setSources([])}>Clear all</button>}
      {sources.map(s=><details key={s.id}>
        <summary>{s.label}{s.truncated?" · excerpts only":""}</summary>
        <button type="button" onClick={()=>setSources(sources.filter(x=>x.id!==s.id))}>Remove</button>
        <pre>{s.text.slice(0,4000)}</pre>
      </details>)}
    </details>
    <small>Image and video generation are not supported by the current chat API. Text/code/diagrams and locally extracted file content can be discussed with your selected model.</small>
    <div className="term-settings-actions"><button type="button" className="term-settings-connect" onClick={close}>Done</button></div>
  </div>;
}
