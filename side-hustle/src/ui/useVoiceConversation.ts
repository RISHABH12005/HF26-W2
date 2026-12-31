import {useEffect,useRef,useState} from "react";
import type {CloudSpeechConfig} from "./cloud-speech";
import {localRecognition} from "./local-speech";
import {bridgeRequest} from "./tools";
import {engine,recognitionNeedsConsent,speechError,speechText,playbackVoice,availablePlaybackLanguages,detectedPlaybackLanguage,type SpeechInput} from "./speech-input";

export function useVoiceConversation(options:{enabled:boolean;suspended?:boolean;model:string;lang:string;online:boolean;ask:(text:string)=>Promise<string|undefined>;abort:()=>void;notify:(text:string)=>void;consent:()=>void;bridgeToken?:string;cloudSpeech?:CloudSpeechConfig}){
  const current=useRef(options);current.current=options;
  const mic=useRef<SpeechInput|null>(null),speech=useRef<SpeechSynthesisUtterance|null>(null);
  const timer=useRef<ReturnType<typeof setTimeout>>();
  const audioContext=useRef<AudioContext|null>(null),audioSource=useRef<AudioBufferSourceNode|null>(null),audioRequest=useRef<AbortController|null>(null);
  const epoch=useRef(0), running=useRef(false),mutedRef=useRef(false),replying=useRef(false);
  const [phase,setPhase]=useState<"idle"|"starting"|"listening"|"thinking"|"speaking"|"muted"|"paused">("idle");
  const [pauseReason,setPauseReason]=useState("");
  const preferences=useRef({lang:options.lang,online:options.online,playbackOnline:false,playbackLang:options.lang});
  const pendingPlayback=useRef<{online:boolean;lang:string}|null>(null);
  const [playbackIssue,setPlaybackIssue]=useState<{lang:string;alternatives:string[];remoteAvailable:boolean;localAvailable:boolean}|null>(null);
  function inspectVoices(lang:string){
    const voices=window.speechSynthesis?.getVoices()||[];
    return {lang,alternatives:availablePlaybackLanguages(voices,lang),remoteAvailable:!!playbackVoice(voices,lang,true),localAvailable:!!playbackVoice(voices,lang)};
  }
  function cancelCurrent(){
    ++epoch.current;
    clearTimeout(timer.current);
    const rec=mic.current;mic.current=null;rec?.abort();
    if(speech.current){speech.current=null;window.speechSynthesis?.cancel();}
    audioRequest.current?.abort();audioRequest.current=null;
    try{audioSource.current?.stop();}catch{}audioSource.current=null;
    if(replying.current){replying.current=false;current.current.abort();}
  }
  function stop(){
    running.current=false;mutedRef.current=false;cancelCurrent();void audioContext.current?.close().catch(()=>{});audioContext.current=null;setPauseReason("");setPhase("idle");
  }
  function pause(message:string){cancelCurrent();mutedRef.current=false;setPauseReason(message);setPhase("paused");}
  function end(message:string){pause(message);}
  function changeSpeech(){
    pendingPlayback.current={online:preferences.current.playbackOnline,lang:preferences.current.playbackLang};
    stop();current.current.consent();
  }
  function listen(){
    if(!running.current||mutedRef.current)return;
    if(document.hidden||current.current.suspended)return pause("Voice paused. Return to chat and retry.");
    const ticket=++epoch.current,active=()=>ticket===epoch.current&&running.current&&!mutedRef.current;
    const lang=preferences.current.lang,online=preferences.current.online;
    const EngineClass=lang==="cloud-auto"?localRecognition("",current.current.cloudSpeech):lang==="auto"?localRecognition(current.current.bridgeToken||""):engine();
    try{
      if(!EngineClass)return end("This browser does not provide conversational speech recognition. Try a supported browser.");
      const rec=new EngineClass();
      if(recognitionNeedsConsent(rec,online)){stop();current.current.consent();return;}
      if("processLocally" in rec&&lang!=="auto"&&lang!=="cloud-auto")rec.processLocally=!online;
      rec.lang=lang;rec.interimResults=false;
      let text="";
      mic.current=rec;setPauseReason("");setPhase("starting");
      rec.onstart=()=>{if(active())setPhase("listening");};
      rec.onprocessing=()=>{if(active())setPhase("thinking");};
      rec.onresult=e=>{if(active()&&mic.current===rec)text=speechText(e);};
      rec.onerror=e=>{if(active()&&mic.current===rec){if(!online&&e.error==="language-not-supported"){changeSpeech();}else end(speechError(e.error));}};
      rec.onend=async()=>{
        if(!active()||mic.current!==rec)return;
        mic.current=null;
        if(!text)return end("No speech detected. Retry when ready.");
        replying.current=true;setPhase("thinking");
        try{
          const answer=await current.current.ask(text);
          if(!active())return;
          replying.current=false;
          if(!answer)return end("No reply. Check the chat and connected model.");
          const synth=window.speechSynthesis;
          const selected=preferences.current.playbackLang;
          const outputLang=(selected==="auto"||selected==="cloud-auto")?detectedPlaybackLanguage(answer,rec.detectedLanguage,navigator.language):selected;
          const voice=playbackVoice(synth?.getVoices()||[],outputLang,preferences.current.playbackOnline);
          const parts=answer.match(/[\s\S]{1,170}(?:\s|$)|[\s\S]{1,170}/gu)||[];
          if(!synth||!voice){
            // Prefer installed device speech. The optional Piper fallback sends reply text
            // only to the same authenticated loopback companion, never the internet.
            const token=current.current.bridgeToken||"",context=audioContext.current;
            if(token.trim()&&context){
              const controller=new AbortController();audioRequest.current=controller;
              try{
                const health=await bridgeRequest("health",token,{},fetch,controller.signal);
                const language=outputLang.toLowerCase().split("-")[0];
                if(active()&&Array.isArray(health.speechPlayback)&&health.speechPlayback.includes(language)){
                  setPhase("speaking");
                  for(const part of parts){
                    if(!active())return;
                    const result=await bridgeRequest("speak",token,{text:part,language},fetch,controller.signal);
                    if(!active())return;
                    if(result.engine!=="local-piper"||result.mime!=="audio/wav"||typeof result.audio!=="string"||result.audio.length>3_000_000)throw Error("Invalid playback audio.");
                    const bytes=Uint8Array.from(atob(result.audio),c=>c.charCodeAt(0));
                    const buffer=await context.decodeAudioData(bytes.buffer);
                    if(!active())return;
                    await context.resume();
                    if(!active())return;
                    await new Promise<void>(resolve=>{const source=context.createBufferSource();audioSource.current=source;source.buffer=buffer;source.connect(context.destination);source.onended=()=>{if(audioSource.current===source)audioSource.current=null;resolve();};source.start();});
                  }
                  if(active()){audioRequest.current=null;timer.current=setTimeout(listen,350);}return;
                }
              }catch{if(!active())return;}
              finally{if(audioRequest.current===controller)audioRequest.current=null;}
            }
            if(active()){stop();setPlaybackIssue(inspectVoices(outputLang));current.current.notify("Your reply is in chat. Choose or configure a playback voice to continue.");}return;
          }
          setPhase("speaking");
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
  function start(online=options.online,lang=options.lang,playbackOnline=false,playbackLang=lang){
    if(running.current)return;
    if(document.hidden||current.current.suspended)return current.current.notify("Return to chat before starting the microphone.");
    if(!current.current.enabled||!current.current.model)return current.current.notify("Connect your model and unlock storage before voice conversation.");
    if(lang==="auto"&&!current.current.bridgeToken?.trim()){
      pendingPlayback.current={online:playbackOnline,lang:playbackLang};current.current.consent();return;
    }
    const voices=window.speechSynthesis?.getVoices()||[];
    if(lang==="cloud-auto"&&(!current.current.cloudSpeech?.allowed||!current.current.cloudSpeech.model))return current.current.notify(speechError("cloud-auto-consent"));
    if(playbackLang!=="auto"&&playbackLang!=="cloud-auto"&&!playbackVoice(voices,playbackLang,playbackOnline)&&!current.current.bridgeToken?.trim()){
      pendingPlayback.current=null;
      setPlaybackIssue(inspectVoices(playbackLang));return;
    }
    setPlaybackIssue(null);
    const EngineClass=lang==="cloud-auto"?localRecognition("",current.current.cloudSpeech):lang==="auto"?localRecognition(current.current.bridgeToken||""):engine();if(!EngineClass)return current.current.notify("This browser cannot recognize speech. Use your device's voice typing or a supported browser.");
    try{if(recognitionNeedsConsent(new EngineClass(),online)){pendingPlayback.current={online:playbackOnline,lang:playbackLang};return current.current.consent();}}
    catch{return current.current.notify("Speech recognition is unavailable.");}
    pendingPlayback.current=null;
    preferences.current={online,lang,playbackOnline,playbackLang};
    if(current.current.bridgeToken?.trim()&&typeof AudioContext!=="undefined"){try{audioContext.current=new AudioContext();void audioContext.current.resume().catch(()=>{});}catch{audioContext.current=null;}}
    running.current=true;mutedRef.current=false;listen();
  }
  function resumeConsent(online:boolean,lang:string){const pending=pendingPlayback.current;pendingPlayback.current=null;const playback=pending?.lang;start(online,lang,pending?.online||false,playback&&playback!=="auto"&&playback!=="cloud-auto"?playback:lang);}
  function dismissPlayback(){pendingPlayback.current=null;setPlaybackIssue(null);}
  function mute(){if(!running.current)return;mutedRef.current=true;cancelCurrent();setPhase("muted");}
  function resume(){if(!running.current)return;mutedRef.current=false;setPauseReason("");listen();}
  function interrupt(){if(!running.current||mutedRef.current)return;cancelCurrent();listen();}
  useEffect(()=>{if(options.suspended&&running.current)pause("Voice paused while another panel or attachment is open. Retry when ready.");},[options.suspended]);
  useEffect(()=>{
    if(!options.enabled){stop();dismissPlayback();}
    const hide=()=>{if(document.hidden&&running.current)pause("Microphone paused while this tab is hidden. Resume when ready.");};
    const synth=window.speechSynthesis;
    const refreshVoices=()=>setPlaybackIssue(issue=>issue?inspectVoices(issue.lang):null);
    synth?.addEventListener?.("voiceschanged",refreshVoices);
    synth?.getVoices();document.addEventListener("visibilitychange",hide);
    return ()=>{synth?.removeEventListener?.("voiceschanged",refreshVoices);document.removeEventListener("visibilitychange",hide);stop();};
  },[options.enabled]);
  return {phase,pauseReason,start,stop,mute,resume,interrupt,changeSpeech,playbackIssue,dismissPlayback,resumeConsent};
}
