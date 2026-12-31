import {AudioLines,Mic,MicOff,Square,Volume2} from "lucide-react";
import {useEffect,useId,useRef,useState} from "react";
import type {useVoiceConversation} from "./useVoiceConversation";

export function VoiceConversationButton({voice,listening,disabled,start,dictate}:{voice:ReturnType<typeof useVoiceConversation>;listening:boolean;disabled:boolean;start:()=>void;dictate:()=>void}){
  const active=voice.phase!=="idle"||listening;
  const [open,setOpen]=useState(false),menu=useRef<HTMLDivElement>(null),id=useId();
  useEffect(()=>{if(active||disabled)setOpen(false);},[active,disabled]);
  return <div ref={menu} className="composer-control-menu" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false);}} onKeyDown={e=>{if(e.key==="Escape"&&open){e.preventDefault();e.stopPropagation();setOpen(false);menu.current?.querySelector("button")?.focus();}}}>
    <button type="button" className={"welcome-command combined-mic"+(active?" voice-running":"")} aria-label={listening?"Stop dictation":active?"End voice conversation":"Microphone"} aria-expanded={open} aria-controls={id} title={active?"Stop voice":"Dictate or voice chat"} disabled={disabled&&!active} onClick={()=>{if(listening){dictate();return;}if(active){voice.stop();return;}setOpen(v=>!v);}}>{active?<Square size={15} fill="currentColor"/>:<Mic size={19}/>}</button>
    {open&&<div id={id} className="composer-action-popover" role="group" aria-label="Voice"><button type="button" onClick={()=>{setOpen(false);dictate();}}><Mic size={16}/> Dictate</button><button type="button" onClick={()=>{setOpen(false);start();}}><AudioLines size={16}/> Voice chat</button></div>}
  </div>;
}
export function VoiceSessionBar({voice}:{voice:ReturnType<typeof useVoiceConversation>}){
  if(voice.phase==="idle")return null;
  return <div className="voice-session-bar" aria-label="Voice conversation controls">
    {voice.phase==="speaking"?<Volume2 size={16}/>:voice.phase==="muted"?<MicOff size={16}/>:<Mic size={16}/>}
    <div className="voice-session-status"><span role="status">{{starting:"Connecting microphone…",listening:"Listening…",thinking:"Thinking…",speaking:"Speaking…",muted:"Muted",paused:"Voice paused"}[voice.phase]}</span>{voice.phase==="paused"&&<small>{voice.pauseReason}</small>}</div>
    {voice.phase==="paused"?<><button type="button" onClick={voice.resume}>Retry</button><button type="button" onClick={voice.changeSpeech}>Speech options</button></>:<button type="button" aria-pressed={voice.phase==="muted"} onClick={voice.phase==="muted"?voice.resume:voice.mute}>{voice.phase==="muted"?"Unmute":"Mute"}</button>}
    {(voice.phase==="speaking"||voice.phase==="thinking")&&<button type="button" onClick={voice.interrupt}>Interrupt</button>}
    <button type="button" onClick={voice.stop}>Stop</button>
  </div>;
}
export type VoiceIntent="dictate"|"conversation";
export function SpeechConsent({intent,lang,onLang,online,onStart,onClose}:{intent:VoiceIntent;lang:string;onLang:(lang:string)=>void;online:boolean;onStart:(online:boolean,lang:string)=>void;onClose:()=>void}){
  const selected=lang==="auto"||lang==="cloud-auto"?"en-IN":lang;
  return <div className="speech-consent" role="dialog" aria-label="Speech recognition consent">
    <strong>{intent==="conversation"?"Voice conversation":"Dictation"}</strong>
    <p>Automatic language detection requires a configured local or cloud speech engine. Choose a browser language below. Online recognition may send microphone audio to the browser’s speech service; it does not use the connected chat API.</p>
    <label>Speech language <select value={selected} onChange={e=>onLang(e.target.value)}><option value="hi-IN">हिन्दी</option><option value="en-IN">English</option><option value="en-US">English (US)</option></select></label>
    <p>If recognition is unavailable, focus your message and use your OS voice typing (Windows: Win+H).</p>
    <div><button type="button" onClick={()=>onStart(true,selected)}>{online?"Start online recognition":"Allow online recognition & start"}</button><button type="button" onClick={onClose}>Cancel</button></div>
  </div>;
}

export function PlaybackChoice({issue,onStart,onDictate,onClose}:{issue:{lang:string;alternatives:string[];remoteAvailable:boolean;localAvailable:boolean};onStart:(lang:string,online:boolean)=>void;onDictate:()=>void;onClose:()=>void}){
  const name=(lang:string)=>{try{return new Intl.DisplayNames(["en"],{type:"language"}).of(lang)||lang;}catch{return lang;}};
  return <div className="speech-consent" role="dialog" aria-label="Choose playback voice"><strong>{name(issue.lang)} playback {issue.localAvailable?"available":"unavailable"}</strong><p>{issue.localAvailable?"The device voice is ready. Retry to start.":issue.alternatives.length?"Choose a playback voice. Your input language will not change.":"No matching device voice. Install one in your system's speech settings or dictate without playback."}</p><div>{issue.alternatives.map(lang=><button type="button" key={lang} onClick={()=>onStart(lang,false)}>Use {name(lang)} playback</button>)}{issue.remoteAvailable&&<button type="button" onClick={()=>onStart(issue.lang,true)}>Allow online playback</button>}<button type="button" onClick={onDictate}>Dictate only</button><button type="button" onClick={()=>onStart(issue.lang,false)}>Retry</button><button type="button" onClick={onClose}>Cancel</button></div>{issue.remoteAvailable&&<small>Online playback may send reply text to your browser's voice service.</small>}</div>;
}
