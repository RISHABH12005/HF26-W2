import {useEffect,useRef,useState} from "react";
import type {CloudSpeechConfig} from "./cloud-speech";
import {localRecognition} from "./local-speech";
import {engine,recognitionNeedsConsent,speechError,speechText,type SpeechInput} from "./speech-input";

export function useDictation(enabled:boolean, lang:string, online:boolean, read:()=>string, write:(text:string)=>void, notify:(text:string)=>void, consent:()=>void,bridgeToken="",cloudSpeech?:CloudSpeechConfig){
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
  function start(allowOnline=online, language=lang){
    if(active.current||!enabled)return;
    if(language==="cloud-auto"&&!cloudSpeech)return notify(speechError("cloud-auto-consent"));
    if(language==="auto"&&!bridgeToken.trim())return consent();
    const EngineClass=language==="cloud-auto"?localRecognition("",cloudSpeech):language==="auto"?localRecognition(bridgeToken):engine();
    if(!EngineClass)return notify("This browser does not provide speech recognition. Focus the composer and use your device's voice typing (Windows: Win+H), or use a supported browser.");
    try{
      const rec=new EngineClass();
      if(recognitionNeedsConsent(rec,allowOnline))return consent();
      if(language!=="auto"&&language!=="cloud-auto"){if(!allowOnline)rec.processLocally=true;else if("processLocally" in rec)rec.processLocally=false;}
      rec.lang=language;
      rec.interimResults=true;
      const before=read();
      rec.onresult=e=>{
        if(active.current===rec){
          const next=speechText(e);if(next)write(before+(before&&!/\s$/.test(before)?" ":"")+next);
        }
      };
      rec.onend=()=>{if(active.current===rec){active.current=null;setListening(false);}};
      rec.onerror=e=>{
        if(active.current!==rec)return;
        rec.onend();
        if(!allowOnline&&e.error==="language-not-supported")consent();
        else notify(speechError(e.error));
      };
      active.current=rec;
      setListening(true);
      rec.start();
    }catch{stop();notify("Cannot start dictation. Check microphone permission; you can also use Windows voice typing (Win+H).");}
  }
  function toggle(){if(active.current){if((active.current.lang==="auto"||active.current.lang==="cloud-auto")&&active.current.stop)active.current.stop();else stop();}else start();}
  return {listening,stop,toggle,start};
}
