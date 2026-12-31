import {AudioLines,Mic,MicOff,Square,Volume2} from "lucide-react";
import type {useVoiceConversation} from "./useVoiceConversation";

export function VoiceConversationButton({voice,disabled,start}:{voice:ReturnType<typeof useVoiceConversation>;disabled:boolean;start:()=>void}){
  const active=voice.phase!=="idle";
  return <button type="button" className={"welcome-command voice-conversation"+(active?" voice-running":"")} aria-label={active?"End voice conversation":"Start voice conversation"} title={active?"End voice conversation":"Talk with My AI (spoken replies)"} disabled={disabled&&!active} onClick={active?voice.stop:start}>
    {active?<Square size={15} fill="currentColor"/>:<AudioLines size={19}/>}
  </button>;
}
export function VoiceSessionBar({voice}:{voice:ReturnType<typeof useVoiceConversation>}){
  if(voice.phase==="idle")return null;
  return <div className="voice-session-bar" aria-label="Voice conversation controls">
    {voice.phase==="speaking"?<Volume2 size={16}/>:voice.phase==="muted"?<MicOff size={16}/>:<Mic size={16}/>}
    <span role="status">{{listening:"Listening…",thinking:"Thinking…",speaking:"Speaking…",muted:"Muted"}[voice.phase]}</span>
    <button type="button" aria-pressed={voice.phase==="muted"} onClick={voice.phase==="muted"?voice.resume:voice.mute}>{voice.phase==="muted"?"Unmute":"Mute"}</button>
    {(voice.phase==="speaking"||voice.phase==="thinking")&&<button type="button" onClick={voice.interrupt}>Interrupt</button>}
    <button type="button" onClick={voice.stop}>Stop</button>
  </div>;
}
export type VoiceIntent="dictate"|"conversation";
export function SpeechConsent({intent,lang,onLang,online,onStart,onClose}:{intent:VoiceIntent;lang:string;onLang:(lang:string)=>void;online:boolean;onStart:(online:boolean,lang:string)=>void;onClose:()=>void}){
  return <div className="speech-consent" role="dialog" aria-label="Speech recognition consent">
    <strong>{intent==="conversation"?"Voice conversation":"Dictation"}</strong>
    <p>On-device recognition may be unavailable in this browser. Online recognition can send microphone audio to the browser's speech service; app transcripts remain in your encrypted local data.</p>
    <label>Speech language <select value={lang} onChange={e=>onLang(e.target.value)}><option value="hi-IN">हिन्दी</option><option value="en-IN">English</option><option value="en-US">English (US)</option></select></label>
    <p>If recognition is unavailable, focus your message and use your OS voice typing (Windows: Win+H).</p>
    <div><button type="button" onClick={()=>onStart(true,lang)}>{online?"Start online recognition":"Allow online recognition & start"}</button><button type="button" onClick={onClose}>Cancel</button></div>
  </div>;
}
