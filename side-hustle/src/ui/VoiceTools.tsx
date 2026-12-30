import { useEffect, useRef, useState } from "react";

type Recognition = {
  lang: string;
  processLocally?: boolean;
  start(): void;
  abort(): void;
  onresult: (event: {results: ArrayLike<ArrayLike<{transcript: string}>>}) => void;
  onend: () => void;
  onerror: (event: {error: string}) => void;
};
type Engine = new () => Recognition;

export type Conversation = {lang:string;setLang:(v:string)=>void;remote:boolean;setRemote:(v:boolean)=>void;model:string; ask:(text:string)=>Promise<string|undefined>; stop:()=>void};
export function VoiceTools({reply, insert, conversation}: {conversation:Conversation; reply: string; insert: (text: string) => void}) {
  const {lang,setLang,remote,setRemote}=conversation;
  const [mode, setMode] = useState<"idle"|"listen"|"read">("idle");
  const [status, setStatus] = useState("");
  const [draft, setDraft] = useState("");
  const mic = useRef<Recognition|null>(null);
  const speech = useRef<SpeechSynthesisUtterance|null>(null);
  const current = useRef(conversation);
  current.current = conversation;
  const session = useRef(0);
  const running = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [phase,setPhase] = useState("");
  const [heard,setHeard] = useState("");
  const [spoken,setSpoken] = useState("");
  const [muted,setMuted]=useState(false);
  function pause(){
    session.current++;
    const rec=mic.current;
    mic.current=null;
    rec?.abort();
    if(speech.current){speech.current=null;window.speechSynthesis.cancel();}
    current.current.stop();
    setMuted(true);setPhase("Muted");
  }
  function cancel() {
    session.current++;
    if(running.current) {
      running.current=false;
      current.current.stop();
      dialog.current?.close();
    }
    const active = mic.current;
    mic.current = null;
    active?.abort();
    if (speech.current) {
      speech.current = null;
      window.speechSynthesis.cancel();
    }
  }
  useEffect(() => {
    window.speechSynthesis?.getVoices();
    const hide=()=>{if(document.hidden){cancel();setMode("idle");}};
    document.addEventListener("visibilitychange",hide);
    return ()=>{document.removeEventListener("visibilitychange",hide);cancel();};
  },[]);
  function end(message="Conversation ended.") {
    cancel();setMode("idle");setStatus(message);
  }
  function startChat(){
    const browser=window as Window & {SpeechRecognition?:Engine; webkitSpeechRecognition?:Engine};
    const Recognizer=browser.SpeechRecognition||browser.webkitSpeechRecognition;
    const synth=window.speechSynthesis;
    const voice=synth?.getVoices().find(v=>v.localService && v.lang.split(/[-_]/)[0]===lang.slice(0,2));
    if(!Recognizer)return setStatus("This browser does not support dictation.");
    if(!voice)return setStatus("Install a local voice for the selected language and retry.");
    const ticket=++session.current;
    const active=()=>ticket===session.current && running.current;
    const listenAgain=()=>{
      if(!active())return;
      try{
        const rec=new Recognizer();
        if(!remote && !("processLocally" in rec))return end("On-device recognition unavailable. Check browser language packs.");
        if(!remote)rec.processLocally=true;
        rec.lang=lang;
        mic.current=rec;
        setPhase("Listening…");
        let text="";
        rec.onresult=e=>{if(active() && mic.current===rec)text=e.results[0][0].transcript.trim();};
        rec.onerror=e=>{if(active() && mic.current===rec)end("Microphone: "+e.error+". Check permission and language support.");};
        rec.onend=async()=>{
          if(!active() || mic.current!==rec)return;
          mic.current=null;
          if(!text)return end("No speech detected. Start again when ready.");
          if(!current.current.model)return end("Reconnect your model.");
          setHeard(text);setSpoken("");setPhase("Thinking…");
          try{
            const answer=await current.current.ask(text);
            if(!active())return;
            if(!answer)return end("No reply. Check your chat and connection.");
            setSpoken(answer);setPhase("Speaking…");
            const parts=answer.match(/[\s\S]{1,170}(?:\s|$)|[\s\S]{1,170}/gu)||[];
            const next=()=>{
              if(!active())return;
              const part=parts.shift();
              if(!part){window.setTimeout(listenAgain,350);return;}
              const line=new SpeechSynthesisUtterance(part);
              speech.current=line;line.lang=voice.lang;line.voice=voice;
              line.onend=()=>{if(active() && speech.current===line){speech.current=null;next();}};
              line.onerror=()=>{if(active())end("Local speech playback failed.");};
              synth.speak(line);
            };
            next();
          }catch{if(active())end("Conversation stopped. Check model and audio settings.");}
        };
        rec.start();
      }catch{end("Could not start the microphone.");}
    };
    setStatus("");setHeard("");setSpoken("");
    setMuted(false);running.current=true;
    if(!dialog.current?.open)dialog.current?.showModal();
    listenAgain();
  }
  function listen() {
    const browser = window as Window & {SpeechRecognition?: Engine; webkitSpeechRecognition?: Engine};
    const EngineClass = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!EngineClass) return setStatus("Dictation is unavailable in this browser.");
    try {
      const rec = new EngineClass();
      if (!remote && !("processLocally" in rec)) return setStatus("On-device dictation unavailable. Use a compatible browser or allow online recognition.");
      if (!remote) rec.processLocally = true;
      rec.lang = lang;
      rec.onresult = e => {
        if (mic.current === rec) setDraft(e.results[0][0].transcript);
      };
      rec.onerror = e => {
        if (mic.current === rec) {mic.current=null;rec.abort();setMode("idle");setStatus("Dictation failed (" + e.error + "). Check microphone access and language packs.");}
      };
      rec.onend = () => {
        if (mic.current === rec) { mic.current = null; setMode("idle"); }
      };
      mic.current = rec;
      setStatus("");
      setMode("listen");
      rec.start();
    } catch {
      cancel(); setMode("idle"); setStatus("Cannot start microphone. Check browser permissions.");
    }
  }
  function read() {
    const synth = window.speechSynthesis;
    const voice = synth?.getVoices().find(v => v.localService && v.lang.split(/[-_]/)[0] === lang.slice(0,2));
    if (!voice) return setStatus("No local voice ready. Install a voice for this language or retry.");
    const line = new SpeechSynthesisUtterance(reply);
    line.voice = voice;
    line.lang = voice.lang;
    line.onend = line.onerror = (e: Event) => {
      if (speech.current !== line) return;
      speech.current = null;
      setMode("idle");
      if (e.type === "error") setStatus("Playback failed. Try a different voice language.");
    };
    setStatus("");
    speech.current = line;
    setMode("read");
    try{synth.speak(line);}catch{speech.current=null;setMode("idle");setStatus("Playback failed. Try a different voice language.");}
  }
  return <div className="source-tool-card">
    <label>Language<select value={lang} disabled={mode !== "idle"} onChange={e => {setLang(e.target.value); setStatus("");}}>
      <option value="hi-IN">हिन्दी</option><option value="en-IN">English</option>
    </select></label>
    <label><input type="checkbox" style={{width:"auto"}} checked={remote} disabled={mode !== "idle"}
      onChange={e => setRemote(e.target.checked)}/> Allow online recognition (audio may leave this device)</label>
    {mode === "idle" ? <>
      <button type="button" onClick={listen}>Dictate a message</button>
      <button type="button" onClick={read} disabled={!reply}>Read latest reply aloud</button>
    </> : <button type="button" onClick={() => {cancel(); setMode("idle");}}>{mode === "read" ? "Stop playback" : "Listening… Cancel"}</button>}
    {draft && <><label>Review transcript<textarea value={draft} onChange={e => setDraft(e.target.value)}/></label>
      <button type="button" disabled={mode !== "idle" || !draft.trim()} onClick={() => insert(draft.trim())}>Insert into chat draft</button></>}
    <small>Conversation sends transcripts to your model. Playback stays local.</small>
    <button type="button" disabled={mode!=="idle" || !conversation.model} onClick={startChat}>{conversation.model ? "Start conversation" : "Connect a model to talk"}</button>
    <dialog ref={dialog} aria-label="Voice conversation" onCancel={e=>{e.preventDefault();end();}}
      onKeyDown={e=>e.stopPropagation()} style={{background:"#17191e",color:"#fafafa",border:"1px solid #626775",borderRadius:18,padding:24,width:"min(440px,80vw)"}}>
      <small>{conversation.model} · {lang}</small>
      <h2 role="status">{phase}</h2>
      <div style={{maxHeight:"45vh",overflow:"auto",whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>
        {heard && <p>{heard}</p>}{spoken && <p>{spoken}</p>}
      </div>
      <button type="button" aria-pressed={muted} onClick={muted?startChat:pause}>{muted?"Unmute":"Mute"}</button>
      {!muted&&phase!=="Listening…"&&<button type="button" onClick={()=>{pause();startChat();}}>Interrupt & listen</button>}
      <button type="button" onClick={()=>end()}>End conversation</button>
    </dialog>
    <small role="status">{status}</small>
  </div>;
}
