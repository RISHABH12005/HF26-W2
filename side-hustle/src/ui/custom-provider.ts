import { type ProviderName, type ModelOption, validNumber } from "./providers.ts";

export function resolveApiProvider(name:string):Exclude<ProviderName,"ollama"> {
  switch(name.trim().toLowerCase().replace(/\s+/g," ")){
    case "openai": case "open ai": return "openai";
    case "anthropic": case "claude": return "anthropic";
    case "google": case "gemini": case "google gemini": return "google";
    case "openrouter": case "open router": return "openrouter";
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
export function providerUsageScope(kind:ProviderName,label:string,url:string){
  if(kind!=="compatible"||!label||label==="OpenAI-compatible")return kind;
  let normalized=url.trim();
  try{normalized=compatibleEndpoint(url).base;}catch{}
  return "custom/"+encodeURIComponent(label.trim().toLowerCase())+"/"+encodeURIComponent(normalized);
}
type ChatMessage={role:string;content:string};
async function request(baseUrl:string,apiKey:string,route:"/models"|"/chat/completions",body:object|undefined,fetcher:typeof fetch,signal?:AbortSignal){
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
export async function customChat(base:string,key:string,model:string,messages:ChatMessage[],fetcher=fetch,signal?:AbortSignal){
  const data=await request(base,key,"/chat/completions",{model,messages,stream:false},fetcher,signal);
  const answer=data?.choices?.[0]?.message?.content;
  if(typeof answer!=="string")throw Error("The endpoint did not return a text chat completion.");
  return {answer,model,usage:{inputTokens:validNumber(data.usage?.prompt_tokens)?data.usage.prompt_tokens:null,outputTokens:validNumber(data.usage?.completion_tokens)?data.usage.completion_tokens:null,costUsd:null}};
}
