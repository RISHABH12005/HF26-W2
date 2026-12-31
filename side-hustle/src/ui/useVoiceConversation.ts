import {useEffect,useRef,useState} from "react";
import {engine,recognitionNeedsConsent,speechError,speechText,playbackVoice,availablePlaybackLanguages,type SpeechInput} from "./speech-input";

export function useVoiceConversation(options:{enabled:boolean;model:string;lang:string;online:boolean;ask:(text:string)=>Promise<string|undefined>;abort:()=>void;notify:(text:string)=>void;consent:()=>void}){
  const current=useRef(options);current.current=options;
  const mic=useRef<SpeechInput|null>(null),speech=useRef<SpeechSynthesisUtterance|null>(null);
  const timer=useRef<ReturnType<typeof setTimeout>>();
  const epoch=useRef(0), running=useRef(false),mutedRef=useRef(false),replying=useRef(false);
  const [phase,setPhase]=useState<"idle"|"listening"|"thinking"|"speaking"|"muted">("idle");
  const preferences=useRef({lang:options.lang,online:options.online,playbackOnline:false});
  const pendingPlayback=useRef(false);
  const [playbackIssue,setPlaybackIssue]=useState<{lang:string;alternatives:string[];remoteAvailable:boolean}|null>(null);
  function cancelCurrent(){
    ++epoch.current;
    clearTimeout(timer.current);
    const rec=mic.current;mic.current=null;rec?.abort();
    if(speech.current){speech.current=null;window.speechSynthesis?.cancel();}
    if(replying.current){replying.current=false;current.current.abort();}
  }
  function stop(){
    running.current=false;mutedRef.current=false;cancelCurrent();setPhase("idle");
  }
  function end(message:string){stop();current.current.notify(message);}
  function listen(){
    if(!running.current||mutedRef.current)return;
    const ticket=++epoch.current,active=()=>ticket===epoch.current&&running.current&&!mutedRef.current;
    const EngineClass=engine();
    const lang=preferences.current.lang,online=preferences.current.online;
    try{
      if(!EngineClass)return end("This browser does not provide conversational speech recognition. Try a supported browser.");
      const rec=new EngineClass();
      if(recognitionNeedsConsent(rec,online)){stop();current.current.consent();return;}
      if("processLocally" in rec)rec.processLocally=!online;
      rec.lang=lang;rec.interimResults=false;
      let text="";
      mic.current=rec;setPhase("listening");
      rec.onresult=e=>{if(active()&&mic.current===rec)text=speechText(e);};
      rec.onerror=e=>{if(active()&&mic.current===rec){if(!online&&e.error==="language-not-supported"){stop();current.current.consent();}else end(speechError(e.error));}};
      rec.onend=async()=>{
        if(!active()||mic.current!==rec)return;
        mic.current=null;
        if(!text)return end("No speech detected. Start voice conversation again when ready.");
        replying.current=true;setPhase("thinking");
        try{
          const answer=await current.current.ask(text);
          if(!active())return;
          replying.current=false;
          if(!answer)return end("No reply. Check the chat and connected model.");
          const synth=window.speechSynthesis;
          const voice=playbackVoice(synth?.getVoices()||[],lang,preferences.current.playbackOnline);
          if(!synth||!voice)return end("Your reply is in the chat. Speech playback is no longer available.");
          setPhase("speaking");
          const parts=answer.match(/[\s\S]{1,170}(?:\s|$)|[\s\S]{1,170}/gu)||[];
          function next(){
            if(!active())return;
            const part=parts.shift();
            if(!part){timer.current=setTimeout(listen,350);return;}
            const line=new SpeechSynthesisUtterance(part);speech.current=line;line.lang=voice!.lang;line.voice=voice!;
            line.onend=()=>{if(active()&&speech.current===line){speech.current=null;next();}};
            line.onerror=()=>{if(active())end("Speech playback failed; the reply remains in chat.");};
            synth.speak(line);
          }
          next();
        }catch{if(active())end("Voice conversation could not complete. Check the model and audio settings.");}
      };
      rec.start();
    }catch{end("Could not start the microphone. Check browser permission.");}
  }
  function start(online=options.online,lang=options.lang,playbackOnline=false){
    if(running.current)return;
    if(!current.current.enabled||!current.current.model)return current.current.notify("Connect your model and unlock storage before voice conversation.");
    const voices=window.speechSynthesis?.getVoices()||[];
    if(!playbackVoice(voices,lang,playbackOnline)){
      pendingPlayback.current=false;
      setPlaybackIssue({lang,alternatives:availablePlaybackLanguages(voices,lang),remoteAvailable:!!playbackVoice(voices,lang,true)});return;
    }
    setPlaybackIssue(null);
    const EngineClass=engine();if(!EngineClass)return current.current.notify("This browser cannot recognize speech. Use your device's voice typing or a supported browser.");
    try{if(recognitionNeedsConsent(new EngineClass(),online)){pendingPlayback.current=playbackOnline;return current.current.consent();}}
    catch{return current.current.notify("Speech recognition is unavailable.");}
    pendingPlayback.current=false;
    preferences.current={online,lang,playbackOnline};
    running.current=true;mutedRef.current=false;listen();
  }
  function resumeConsent(online:boolean,lang:string){const playbackOnline=pendingPlayback.current;pendingPlayback.current=false;start(online,lang,playbackOnline);}
  function dismissPlayback(){pendingPlayback.current=false;setPlaybackIssue(null);}
  function mute(){if(!running.current)return;mutedRef.current=true;cancelCurrent();setPhase("muted");}
  function resume(){if(!running.current)return;mutedRef.current=false;listen();}
  function interrupt(){if(!running.current||mutedRef.current)return;cancelCurrent();listen();}
  useEffect(()=>{
    if(!options.enabled){stop();dismissPlayback();}
    const hide=()=>{if(document.hidden)stop();};
    window.speechSynthesis?.getVoices();document.addEventListener("visibilitychange",hide);
    return ()=>{document.removeEventListener("visibilitychange",hide);stop();};
  },[options.enabled]);
  return {phase,start,stop,mute,resume,interrupt,playbackIssue,dismissPlayback,resumeConsent};
}
