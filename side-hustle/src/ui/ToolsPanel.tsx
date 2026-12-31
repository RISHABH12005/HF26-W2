import { useState } from "react";
import {InfoTip} from "./SettingsControls";
import "./tool-sections.css";
import { bridgeRequest, type Source } from "./tools";

// Advanced setup remains available under /tools (Alt+6), not in the + button.
export function ToolsPanel({token,setToken,sources,setSources,vision,setVision,
  lang,setLang,online,setOnline,streaming,setStreaming,cloud,close}:{
  token:string;setToken:(value:string)=>void;sources:Source[];setSources:(value:Source[])=>void;
  vision:string;setVision:(value:string)=>void;lang:string;setLang:(v:string)=>void;
  online:boolean;setOnline:(v:boolean)=>void;streaming:boolean;setStreaming:(v:boolean)=>void;cloud?:{provider:string;model:string;allowed:boolean;setAllowed:(v:boolean)=>void;setModel:(v:string)=>void;load:()=>Promise<string[]>};close:()=>void;
}){
  const [connected,setConnected]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const [speechModels,setSpeechModels]=useState<string[]>([]),[speechBusy,setSpeechBusy]=useState(false),[speechError,setSpeechError]=useState("");
  async function run(){
    setBusy(true);setError("");setConnected(false);
    try{await bridgeRequest("health",token,{});setConnected(true);}
    catch(e){setError(e instanceof Error?e.message:"Connection failed.");}
    finally{setBusy(false);}
  }
  return <div className="term-settings source-tools tool-switches">
    <div className="tools-note">Automatic tools <InfoTip label="About tools" text="Links and searches run on Send. Plus attaches files or folders. Image and video generation depend on a supported model; this chat does not generate them."/></div>
    <details className="tool-section">
      <summary>Local companion{connected?" · Connected":""}</summary>
      <small>Web, OCR, vision <InfoTip label="Companion capabilities" text="The local companion reads public websites, scanned PDFs, images and sampled video frames. Wikipedia and GitHub work directly. Attach captions separately for dialogue."/></small>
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
      <summary>Speech</summary>
      <label>Language<select value={lang} onChange={e=>setLang(e.target.value)}><option value="auto">Auto (local Whisper)</option><option value="cloud-auto" disabled={!cloud}>Auto (connected speech API)</option><option value="hi-IN">हिन्दी</option><option value="en-IN">English</option><option value="en-US">English (US)</option></select></label>
      <details className="provider-help"><summary>Set up offline language detection</summary><p>Install faster-whisper in the companion Python environment. Download a multilingual model and set MYAI_WHISPER_MODEL to its local directory before starting the companion. Auto records and transcribes locally; no automatic download or cloud fallback.</p><p>Optional offline playback: install piper-tts and set MYAI_PIPER_MODEL_HI or MYAI_PIPER_MODEL_EN to a local Hindi/English .onnx model with its .onnx.json configuration. Browser voices are preferred when available.</p></details>
      {lang==="cloud-auto"&&<div className="provider-help"><p>{cloud?"The selected speech API receives recordings through this app and may charge for every transcription. No automatic cloud fallback.":"Connect OpenAI, OpenRouter or Groq to use cloud transcription."}</p>{cloud&&<><button type="button" className="term-settings-connect" disabled={speechBusy} onClick={async()=>{setSpeechBusy(true);setSpeechError("");cloud.setAllowed(false);try{const list=await cloud.load();setSpeechModels(list);if(list.length===0)setSpeechError("No speech models reported.");}catch(e){setSpeechError(e instanceof Error?e.message:"Speech discovery failed.");}finally{setSpeechBusy(false);}}}>{speechBusy?"Checking…":"Find speech models"}</button><label>Speech model<select value={cloud.model} onChange={e=>{cloud.setModel(e.target.value);cloud.setAllowed(false);}}><option value="">Select a speech model</option>{[...new Set([cloud.model,...speechModels].filter(Boolean))].map(id=><option key={id} value={id}>{id}</option>)}</select></label><label><input type="checkbox" disabled={!cloud.model} checked={cloud.allowed} onChange={e=>cloud.setAllowed(e.target.checked)}/>Allow audio upload and potential transcription charges for this session</label></>}{speechError&&<small role="alert">{speechError}</small>}</div>}
      {lang!=="auto"&&lang!=="cloud-auto"&&<label><input type="checkbox" checked={online} onChange={e=>setOnline(e.target.checked)}/>Allow online browser recognition (microphone audio may leave device)</label>}
      <small>Speech engines <InfoTip label="Speech support" text="Auto detects speech with a configured local multilingual Whisper companion. Fixed languages use browser speech. If unavailable, type or use Windows voice typing (Win+H). Online audio or playback text may leave your device only with permission."/></small>
    </details>
    <details className="tool-section">
      <summary>Model response</summary>
      <label><input type="checkbox" checked={streaming} onChange={e=>setStreaming(e.target.checked)}/>Live streaming <InfoTip label="Streaming support" text="Receive actual text chunks while the model generates. Turn this off for providers or models that reject streaming. No additional inference request is sent automatically."/></label>
    </details>
    <details className="tool-section">
      <summary>Sources{sources.length?` · ${sources.length}`:""}</summary>
      {sources.length>0&&<button type="button" onClick={()=>setSources([])}>Clear all</button>}
      {sources.map(s=><details key={s.id}>
        <summary>{s.label}{s.truncated?" · excerpts only":""}</summary>
        <button type="button" onClick={()=>setSources(sources.filter(x=>x.id!==s.id))}>Remove</button>
        <pre>{s.text.slice(0,4000)}</pre>
      </details>)}
    </details>
    <div className="term-settings-actions"><button type="button" className="term-settings-connect" onClick={close}>Done</button></div>
  </div>;
}
