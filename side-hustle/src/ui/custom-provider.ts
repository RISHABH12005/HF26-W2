import {consumeDirectStream} from "./stream-response.ts";
import { type ProviderName, type ModelOption, providerNames, validNumber } from "./providers.ts";

export function resolveApiProvider(name:string):Exclude<ProviderName,"ollama"> {
  switch(name.trim().toLowerCase().replace(/\s+/g," ")){
    case "openai": case "open ai": return "openai";
    case "anthropic": case "claude": return "anthropic";
    case "google": case "gemini": case "google gemini": return "google";
    case "openrouter": case "open router": return "openrouter";
    case "ollama": case "ollama cloud": case "ollama-cloud": return "ollama-cloud";
    default: return "compatible";
  }
}
export function cleanProviderLabel(value:unknown){
  return typeof value==="string"?value.replace(/[\u0000-\u001f\u007f]/g,"").trim().slice(0,100):"";
}
export function compatibleEndpoint(value:string){
  let url:URL;
  try{url=new URL(value.trim());}catch{throw Error("Enter the provider's OpenAI-compatible API base URL.");}
  const loopback=["localhost","127.0.0.1","[::1]"].includes(url.hostname);
  if(!url.hostname||(!loopback&&url.protocol!=="https:")||!["https:","http:"].includes(url.protocol)||url.username||url.password||url.search||url.hash||/[\\\s]/.test(value.trim()))throw Error("Use HTTPS for cloud APIs, or HTTP/HTTPS on localhost. Do not include credentials, query parameters or fragments.");
  const base=url.origin+url.pathname.replace(/\/+$/,"");
  return {base,loopback};
}
export function isLocalEndpoint(value:string){try{return compatibleEndpoint(value).loopback;}catch{return false;}}
export function localBackendDestination(backend:"lmstudio"|"compatible"):ApiDestination {
  return backend==="lmstudio"?{kind:"compatible",label:"LM Studio",base:"http://localhost:1234/v1"}:{kind:"compatible",label:"Local API",base:"http://localhost:8000/v1"};
}
type NativeApiProvider = Exclude<ProviderName,"ollama"|"compatible">;
const nativeBases:Record<NativeApiProvider,string>={
  openai:"https://api.openai.com/v1",
  anthropic:"https://api.anthropic.com/v1",
  google:"https://generativelanguage.googleapis.com/v1beta",
  openrouter:"https://openrouter.ai/api/v1",
  "ollama-cloud":"https://ollama.com/api",
};
export type ApiDestination={kind:Exclude<ProviderName,"ollama">;label:string;base:string};
// Explicit provider-name presets; never infer destinations from generic API keys.
// Verified against each provider's official API documentation.
const compatiblePresets:Record<string,{label:string;base:string}>={
  deepseek:{label:"DeepSeek",base:"https://api.deepseek.com"},
  groq:{label:"Groq",base:"https://api.groq.com/openai/v1"},
  mistral:{label:"Mistral",base:"https://api.mistral.ai/v1"},
  "together ai":{label:"Together AI",base:"https://api.together.ai/v1"},
  together:{label:"Together AI",base:"https://api.together.ai/v1"},
  "lm studio":{label:"LM Studio",base:"http://localhost:1234/v1"},
  lmstudio:{label:"LM Studio",base:"http://localhost:1234/v1"},
};
const normalizeName=(value:string)=>value.trim().toLowerCase().replace(/\s+/g," ");
export function isKnownProviderInput(value:string){return resolveApiProvider(value)!=="compatible"||Object.hasOwn(compatiblePresets,normalizeName(value));}

export function nativeDestination(kind:ProviderName):ApiDestination|null{
  if(kind==="ollama"||kind==="compatible")return null;
  return {kind,label:providerNames[kind],base:nativeBases[kind]};
}
// Prefixes suggest a destination, never validate credentials or initiate requests.
export function detectKeyDestination(value:string):ApiDestination|null{
  const key=value.trim();
  if(/^sk-proj-/.test(key))return nativeDestination("openai");
  if(/^sk-ant-/.test(key))return nativeDestination("anthropic");
  if(/^sk-or-v1-/.test(key))return nativeDestination("openrouter");
  if(/^(AIza|AQ\.)/.test(key))return nativeDestination("google");
  return null;
}
export function isApiUrl(value:string){return /^https?:\/\//i.test(value.trim());}
export function isOllamaCloudEndpoint(value:string){
  try{return ["https://ollama.com","https://ollama.com/v1","https://ollama.com/api"].includes(compatibleEndpoint(value).base);}
  catch{return false;}
}
export function destinationFromInput(value:string):ApiDestination{
  const kind=resolveApiProvider(value);
  const native=nativeDestination(kind);
  if(native)return native;
  const preset=Object.hasOwn(compatiblePresets,normalizeName(value))?compatiblePresets[normalizeName(value)]:null;if(preset)return {kind:"compatible",...preset};
  const {base,loopback}=compatibleEndpoint(value);
  if(isOllamaCloudEndpoint(base))return nativeDestination("ollama-cloud")!;
  // Match the actual origin and exact base, not a look-alike hostname or path.
  for(const key of Object.keys(nativeBases) as NativeApiProvider[]){
    if(base===nativeBases[key]||base===new URL(nativeBases[key]).origin)return nativeDestination(key)!;
  }
  const matched=Object.values(compatiblePresets).find(item=>item.base===base);
  return {kind:"compatible",label:matched?.label||(loopback?"Local API":new URL(base).hostname),base};
}
export function configuredDestination(kind:ProviderName,label:string,url:string):ApiDestination|null{
  const native=nativeDestination(kind);
  if(native)return native;
  if(kind!=="compatible"||!url.trim())return null;
  try{return {kind,label:cleanProviderLabel(label)||new URL(compatibleEndpoint(url).base).hostname,base:compatibleEndpoint(url).base};}catch{return null;}
}
export function canConnectApi(destination:ApiDestination|null,key:string){
  if(!destination||isApiUrl(key)||/[\r\n]/.test(key)||key.length>4096)return false;
  const inferred=detectKeyDestination(key);
  if(inferred&&inferred.base!==destination.base)return false;
  return Boolean(key.trim())||compatibleEndpoint(destination.base).loopback;
}
export function providerUsageScope(kind:ProviderName,label:string,url:string){
  if(kind!=="compatible"||!label||label==="OpenAI-compatible")return kind;
  let normalized=url.trim();
  try{normalized=compatibleEndpoint(url).base;}catch{}
  return "custom/"+encodeURIComponent(label.trim().toLowerCase())+"/"+encodeURIComponent(normalized);
}
type ChatMessage={role:string;content:string};
async function request(baseUrl:string,apiKey:string,route:"/models"|"/chat/completions",body:object|undefined,fetcher:typeof fetch,signal?:AbortSignal,onDelta?:(text:string)=>void){
  const {base,loopback}=compatibleEndpoint(baseUrl);
  if(apiKey.length>4096||/[\r\n]/.test(apiKey))throw Error("Invalid API key.");
  if(!loopback&&!apiKey.trim())throw Error("Enter your API key for this provider.");
  const timeout=AbortSignal.timeout(route==="/models"?35000:150000);
  const options:RequestInit&{targetAddressSpace?:"loopback"}={
    method:body?"POST":"GET",headers:{...(body?{"Content-Type":"application/json"}:{}),...(apiKey.trim()?{Authorization:"Bearer "+apiKey.trim()}:{})},
    ...(body?{body:JSON.stringify(body)}:{}),credentials:"omit",mode:"cors",cache:"no-store",redirect:"error",signal:signal?AbortSignal.any([signal,timeout]):timeout,
    ...(loopback?{targetAddressSpace:"loopback"}:{}),
  };
  let response:Response;
  try{response=await fetcher(base+route,options);}
  catch{signal?.throwIfAborted();throw Error("Could not reach this API directly. Check the base URL and browser CORS/local-network permissions, or use the local companion.");}
  if(!response.ok)throw Error("Provider returned HTTP "+response.status+". Check your endpoint, API key and account access.");
  if(onDelta)return consumeDirectStream(response,options.signal||undefined,"compatible",onDelta);
  try{return await response.json();}catch{throw Error("The endpoint did not return OpenAI-compatible JSON.");}
}
export async function customModels(base:string,key:string,fetcher=fetch):Promise<ModelOption[]>{
  const data=await request(base,key,"/models",undefined,fetcher);
  if(!Array.isArray(data?.data))throw Error("The endpoint did not return an OpenAI-compatible model list.");
  const models:ModelOption[]=data.data.flatMap((entry:unknown)=>{
    if(!entry||typeof entry!=="object")return [];
    const item=entry as {id?:unknown};
    if(typeof item.id!=="string"||!item.id.trim()||item.id.length>200)return[];
    // Custom endpoints do not provide a universal price or model eligibility schema.
    return [{id:item.id,label:item.id,price:null,billing:"unknown" as const}];
  });
  return [...new Map(models.map(model=>[model.id,model])).values()].slice(0,1000);
}
export async function customChat(base:string,key:string,model:string,messages:ChatMessage[],fetcher=fetch,signal?:AbortSignal,onDelta?:(text:string)=>void){
  const data=await request(base,key,"/chat/completions",{model,messages,stream:!!onDelta},fetcher,signal,onDelta);
  const answer=data?.choices?.[0]?.message?.content;
  if(typeof answer!=="string")throw Error("The endpoint did not return a text chat completion.");
  return {answer,model,usage:{inputTokens:validNumber(data.usage?.prompt_tokens)?data.usage.prompt_tokens:null,outputTokens:validNumber(data.usage?.completion_tokens)?data.usage.completion_tokens:null,costUsd:null}};
}
