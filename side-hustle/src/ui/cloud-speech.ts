/** Explicit cloud transcription adapters. No microphone audio is ever uploaded
 * until the user enables cloud transcription and selects a speech model. */
export type CloudSpeechProvider = "openai"|"openrouter"|"groq";
export type CloudSpeechConfig={provider:CloudSpeechProvider;model:string;key:string;allowed:boolean};
export function cloudSpeechProvider(provider:string,base:string):CloudSpeechProvider|null{
  if(provider==="openai"||provider==="openrouter")return provider;
  if(provider==="compatible"&&base==="https://api.groq.com/openai/v1")return "groq";
  return null;
}
export async function fetchSpeechModels(provider:CloudSpeechProvider,key:string,fetcher=fetch){
  const response=await fetcher("/api/speech/models",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+key},body:JSON.stringify({provider}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Speech model discovery failed.");
  return Array.isArray(data.models)?data.models.filter((m:unknown):m is string=>typeof m==="string"):[];
}
export async function cloudTranscribe(config:CloudSpeechConfig,body:{audio:string;mime:string},signal:AbortSignal,fetcher=fetch){
  if(!config.allowed||!config.key.trim()||!config.model.trim())throw Error("Cloud speech needs a selected model and explicit permission.");
  const response=await fetcher("/api/speech/transcribe",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+config.key},body:JSON.stringify({...body,provider:config.provider,model:config.model,consent:true}),redirect:"error",cache:"no-store",signal:AbortSignal.any([signal,AbortSignal.timeout(90000)])});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Cloud transcription failed.");return data;
}
