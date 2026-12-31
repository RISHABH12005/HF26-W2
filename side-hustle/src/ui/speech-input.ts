export type SpeechInput = {
  lang:string;processLocally?:boolean;interimResults:boolean;detectedLanguage?:string;onprocessing?:()=>void;
  continuous?:boolean;
  start():void;abort():void;stop?():void;
  onstart?:()=>void;
  onresult:(event:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void;
  onend:()=>void;
  onerror:(event:{error:string})=>void;
};
export type RecognitionEngine = new()=>SpeechInput;
export function engine(browser:Window=window){
  const w=browser as Window & {SpeechRecognition?:RecognitionEngine;webkitSpeechRecognition?:RecognitionEngine};
  return w.SpeechRecognition||w.webkitSpeechRecognition;
}
export function recognitionNeedsConsent(rec:SpeechInput,online:boolean){return !online&&!("processLocally" in rec);}
export function speechError(error:string){
  if(error==="cloud-auto-consent")return "Open Tools → Speech, select a speech model and allow cloud audio before dictating. Your provider may charge for transcription.";
  if(error==="cloud-auto-failed")return "Cloud transcription failed. Check model access, credit and rate limits.";
  if(error==="local-auto-unavailable")return "Automatic speech needs the local Whisper companion. Open Tools → Speech to set it up, or choose a fixed browser language / use device voice typing.";
  if(error==="local-auto-failed")return "Local transcription failed. Check the Whisper companion and try again.";
  if(error==="audio-too-long")return "Please record a shorter message.";
  if(error==="not-allowed"||error==="service-not-allowed")return "Microphone permission or speech service denied. Check the site's microphone permission. If Brave blocks recognition, use OS voice typing (Windows: Win+H) or a supported browser.";
  if(error==="network")return "Voice service unavailable in Brave. Type or use Win+H.";
  if(error==="language-not-supported")return "Local recognition for this language isn't installed or supported. Choose another speech language or allow online recognition.";
  if(error==="audio-capture")return "No microphone input is available. Check your recording device and browser permission.";
  if(error==="no-speech")return "No speech detected. Try again.";
  return "Speech recognition stopped ("+error+"). Try the device's voice typing or another supported browser.";
}
export function speechText(event:{results:ArrayLike<ArrayLike<{transcript:string}>>}){
  return Array.from(event.results,r=>r[0]?.transcript||"").join(" ").trim();
}

export type PlaybackVoice=Pick<SpeechSynthesisVoice,"lang"|"localService">;
export function playbackVoice<T extends PlaybackVoice>(voices:readonly T[],lang:string,allowOnline=false):T|undefined{
  const language=lang.toLowerCase().split(/[-_]/)[0];
  const matching=voices.filter(voice=>voice.lang.toLowerCase().split(/[-_]/)[0]===language);
  const exact=(voice:T)=>voice.lang.toLowerCase().replace(/_/g,"-")===lang.toLowerCase().replace(/_/g,"-");
  return matching.find(v=>v.localService&&exact(v))||matching.find(v=>v.localService)||(allowOnline?(matching.find(exact)||matching[0]):undefined);
}
export function availablePlaybackLanguages(voices:readonly PlaybackVoice[],preferred:string){
  return [...new Set(["hi-IN","en-IN","en-US",...voices.filter(v=>v.localService).map(v=>v.lang)])].filter(lang=>lang!==preferred&&lang.split("-")[0]!==preferred.split("-")[0]&&!!playbackVoice(voices,lang)).filter((lang,index,all)=>all.findIndex(other=>other.split("-")[0]===lang.split("-")[0])===index).slice(0,4);
}

/** Prefer the detected speech language, not the language of a selected fallback voice. */
export function detectedPlaybackLanguage(answer:string,detected?:string,fallback="en-IN"){
  if(/[\u0900-\u097F]/u.test(answer))return "hi-IN";
  if(detected?.toLowerCase()==="hindi")return "hi-IN";
  if(detected?.toLowerCase()==="english")return "en-IN";
  if(detected&&/^[a-z]{2,3}(?:-[a-z]{2,8})?$/i.test(detected)){if(detected==="hi")return "hi-IN";if(detected==="en")return "en-IN";return detected;}
  return (fallback==="auto"||fallback==="cloud-auto")?"en-IN":fallback;
}
