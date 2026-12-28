import {useEffect,useRef,useState} from "react";

type SpeechInput = {
  lang:string; processLocally?:boolean; interimResults:boolean;
  start():void; abort():void;
  onresult:(event:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void;
  onerror:(event:{error:string})=>void;
  onend:()=>void;
};
type Engine = new()=>SpeechInput;

export function useDictation(enabled:boolean, lang:string, online:boolean, write:(text:string)=>void, notify:(text:string)=>void){
  const active=useRef<SpeechInput|null>(null);
  const [listening,setListening]=useState(false);
  function stop(){
    const rec=active.current;
    active.current=null;
    rec?.abort();
    setListening(false);
  }
  useEffect(()=>{
    if(!enabled)stop();
    const hide=()=>{if(document.hidden)stop();};
    document.addEventListener("visibilitychange",hide);
    return ()=>{document.removeEventListener("visibilitychange",hide);stop();};
  },[enabled]);
  function toggle(){
    if(active.current)return stop();
    if(!enabled)return;
    const browser=window as Window & {SpeechRecognition?:Engine;webkitSpeechRecognition?:Engine};
    const EngineClass=browser.SpeechRecognition||browser.webkitSpeechRecognition;
    if(!EngineClass)return notify("Dictation isn’t supported in this browser.");
    try{
      const rec=new EngineClass();
      if(!online&&!("processLocally" in rec))return notify("Offline dictation unavailable. See + → Voice options.");
      if(!online)rec.processLocally=true;
      rec.lang=lang;
      rec.interimResults=true;
      rec.onresult=e=>{
        if(active.current===rec)write(Array.from(e.results,r=>r[0].transcript).join(" ").trim());
      };
      rec.onend=()=>{if(active.current===rec){active.current=null;setListening(false);}};
      rec.onerror=e=>{
        if(active.current!==rec)return;
        rec.onend();
        notify(e.error==="not-allowed"?"Allow microphone access in your browser.":"Dictation: "+e.error+". See + → Voice options.");
      };
      active.current=rec;
      setListening(true);
      rec.start();
    }catch{stop();notify("Could not start dictation. Check microphone access.");}
  }
  return {listening,stop,toggle};
}
