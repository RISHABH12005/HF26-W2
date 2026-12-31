export type SpeechInput = {
  lang:string;processLocally?:boolean;interimResults:boolean;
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
  if(error==="not-allowed"||error==="service-not-allowed")return "Microphone permission or speech service denied. Check the site's microphone permission. If Brave blocks recognition, use OS voice typing (Windows: Win+H) or a supported browser.";
  if(error==="network")return "Browser speech service is unavailable (network). Brave may not provide online speech recognition. Use Windows voice typing (Win+H) in the composer, or a browser with working recognition.";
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
  return ["hi-IN","en-IN","en-US"].filter(lang=>lang!==preferred&&lang.split("-")[0]!==preferred.split("-")[0]&&!!playbackVoice(voices,lang)).filter((lang,index,all)=>all.findIndex(other=>other.split("-")[0]===lang.split("-")[0])===index);
}
