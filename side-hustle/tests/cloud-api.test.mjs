import test from "node:test";
import assert from "node:assert/strict";
process.env.VERCEL = "1";
process.env.AI_API_KEY = "server-secret-must-not-be-used";
const {default:app} = await import("../server/index.mjs");
const server = app.listen(0, "127.0.0.1");
await new Promise(resolve => server.once("listening",resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const originalFetch = globalThis.fetch;
const key = "test-key";
const calls = [];
globalThis.fetch = async (url, opts) => {
  if (String(url).startsWith(base)) return originalFetch(url,opts);
  calls.push([url,opts]);
  assert.equal(opts.headers.Authorization, "Bearer " + key);
  if (url==="https://ollama.com/api/usage?range=24h") {
    assert.equal(opts.redirect,"error");assert.equal(opts.cache,"no-store");
    return Response.json({range:"24h",totals:{request_count:0}});
  }
  if (url==="https://ollama.com/api/tags") {
    assert.equal(opts.redirect,"error");assert.equal(opts.cache,"no-store");
    return Response.json({models:[{name:"gemma4:31b",model:"gemma4:31b"},{name:"gemma4:31b"},{name:"embedding",capabilities:["embedding"]}]});
  }
  if (url==="https://ollama.com/api/chat") {
    assert.equal(opts.redirect,"error");assert.equal(opts.cache,"no-store");
    const body=JSON.parse(opts.body);assert.equal(body.model,"gemma4:31b");assert.equal(body.stream,false);assert.equal(body.messages.at(-1).content,"hello");
    return Response.json({message:{content:"cloud reply"},prompt_eval_count:25,eval_count:13});
  }
  if (url.endsWith("/key")) return Response.json({data:{limit:10,limit_remaining:8,limit_reset:"monthly",is_free_tier:false,free_model_daily_requests:{used:6,limit:50,remaining:44}}});
  if (url.endsWith("/models")) return Response.json({data:[
    {id:"openrouter/free",name:"Free Models Router",architecture:{input_modalities:["text"],output_modalities:["text"]},pricing:{prompt:"0",completion:"0"}},
    {id:"test/free:free",name:"Free Model",architecture:{input_modalities:["text"],output_modalities:["text"]},pricing:{prompt:"0",completion:"0"}},
    {id:"test/paid",name:"Paid Model",architecture:{input_modalities:["text","image"],output_modalities:["text"]},supported_parameters:["tools"],pricing:{prompt:"0.000002",completion:"0.000004"}},
    {id:"test/zero",name:"Zero token rate",architecture:{input_modalities:["text"],output_modalities:["text"]},pricing:{prompt:"0",completion:"0"}},
    {id:"test/request-fee",name:"Request fee",architecture:{input_modalities:["text"],output_modalities:["text"]},pricing:{prompt:"0",completion:"0",request:"0.001"}},
    {id:"test/image",architecture:{input_modalities:["text"],output_modalities:["image"]},pricing:{prompt:"0",completion:"0"}}
  ]});
  if (url.endsWith("/chat/completions")) {
    assert.equal(JSON.parse(opts.body).model,"test/paid");
    return Response.json({choices:[{message:{content:"test response"}}],usage:{prompt_tokens:100,completion_tokens:50,cost:0.0004}});
  }
  throw new Error("Unexpected provider URL");
};
const post = (route,body,auth=true) => originalFetch(base+route,{method:"POST",headers:{"Content-Type":"application/json",...(auth?{Authorization:"Bearer "+key}:{})},body:JSON.stringify(body)});
test("missing key cannot use configured server fallback", async () => {
  const r = await post("/api/models",{provider:"openai"},false);
  assert.equal(r.status,401);
  assert.equal(calls.length,0);
});
test("OpenRouter loads live pricing, free models and key-specific quota",async () => {
  const r = await post("/api/models",{provider:"openrouter"});
  assert.equal(r.status,200);
  assert.equal(r.headers.get("cache-control"),"no-store");
  const result=await r.json();
  assert.equal(result.models.length,5);
  assert.equal(result.models.find(m=>m.id==="openrouter/free").billing,"free");
  assert.deepEqual(result.models[0],{id:"test/free:free",label:"Free Model",price:{inputPerMillion:0,outputPerMillion:0},billing:"free",capabilities:{inputs:["text"],outputs:["text"]}});
  assert.equal(result.models.find(m=>m.id==="test/paid").price.outputPerMillion,4);
  assert.deepEqual(result.models.find(m=>m.id==="test/paid").capabilities,{inputs:["text","image"],outputs:["text"],nativeTools:true});
  assert.equal(result.models.find(m=>m.id==="test/zero").billing,"unknown");
  assert.equal(result.models.find(m=>m.id==="test/request-fee").billing,"paid");
  assert.equal(result.models.find(m=>m.id==="test/request-fee").requestPrice,0.001);
  assert.equal(result.quota.remaining,8);assert.deepEqual(result.quota.freeDaily,{used:6,limit:50,remaining:44});
});
test("OpenRouter chat accepts slash model IDs and reports usage and quota",async () => {
  const r = await post("/api/chat",{provider:"openrouter",model:"test/paid",message:"hello",history:[]});
  assert.equal(r.status,200);
  const result=await r.json();
  assert.equal(result.answer,"test response");
  assert.equal(result.usage.costUsd,0.0004);
  assert.equal(result.usage.inputTokens,100);
  assert.equal(result.quota.limit,10);
});
test("server workspace endpoints no longer retain or expose device files",async()=>{
  const r=await originalFetch(base+"/api/files");assert.equal(r.status,410);
  const p=await post("/api/folders",{path:"private"});assert.equal(p.status,410);
});
test("cloud request disconnect propagates cancellation upstream",async()=>{
  const previous=globalThis.fetch;
  let started,aborted;
  const ready=new Promise(resolve=>{started=resolve;});
  const cancelled=new Promise(resolve=>{aborted=resolve;});
  globalThis.fetch=async(url,opts)=>{
    if(!String(url).endsWith("/chat/completions"))return previous(url,opts);
    started();
    return new Promise((resolve,reject)=>{
      opts.signal.addEventListener("abort",()=>{aborted();reject(opts.signal.reason);},{once:true});
    });
  };
  const controller=new AbortController();
  try{
    const request=originalFetch(base+"/api/chat",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+key},body:JSON.stringify({provider:"openrouter",model:"test/paid",message:"hello"}),signal:controller.signal});
    const rejected=assert.rejects(request,{name:"AbortError"});
    await ready;controller.abort();
    await rejected;
    await Promise.race([cancelled,new Promise((_,reject)=>setTimeout(()=>reject(Error("Upstream not cancelled")),2000))]);
  }finally{globalThis.fetch=previous;}
});
test("Ollama Cloud discovers models and chats using only the fixed authenticated cloud endpoints",async()=>{
  const start=calls.length;
  const models=await post("/api/models",{provider:"ollama-cloud",baseUrl:"https://untrusted.example"});
  assert.equal(models.status,200);
  assert.deepEqual(await models.json(),{models:[{id:"gemma4:31b",label:"gemma4:31b",price:null,billing:"cloud"}],quota:null});
  const reply=await post("/api/chat",{provider:"ollama-cloud",model:"gemma4:31b",message:"hello",baseUrl:"https://untrusted.example"});
  assert.equal(reply.status,200);
  const result=await reply.json();assert.equal(result.answer,"cloud reply");
  assert.deepEqual(result.usage,{inputTokens:25,outputTokens:13,costUsd:null});
  assert.deepEqual(calls.slice(start).map(call=>call[0]),["https://ollama.com/api/usage?range=24h","https://ollama.com/api/tags","https://ollama.com/api/chat"]);
  assert.equal((await post("/api/models",{provider:"ollama-cloud"},false)).status,401);
});
test("Ollama Cloud returns actionable authentication and rate-limit errors without exposing upstream secrets",async()=>{
  const prev=globalThis.fetch;
  try {
    for(const status of [401,403,429]){
      globalThis.fetch=async(url)=>{assert.equal(url,"https://ollama.com/api/usage?range=24h");return Response.json({error:"private-key-not-for-client"},{status});};
      const r=await post("/api/models",{provider:"ollama-cloud"});
      assert.equal(r.status,status);
      const result=await r.json();assert.match(result.error,status===429?/quota/:/API key/);assert.doesNotMatch(result.error,/private-key/);
    }
  }finally{globalThis.fetch=prev;}
});
test("Ollama chat failures preserve actionable upstream HTTP status and do not leak upstream error text",async()=>{
  const previous=globalThis.fetch;
  try{
    for(const [status,detail,pattern] of [[402,"insufficient credits secret","credits"],[403,"plan denied secret","Access denied"],[404,"model not found secret","Model unavailable"],[400,"invalid request secret","rejected the request"],[429,"limit secret","quota"],[503,"unavailable secret","temporarily unavailable"]]){
      globalThis.fetch=async(url)=>{assert.equal(url,"https://ollama.com/api/chat");return Response.json({error:detail},{status});};
      const r=await post("/api/chat",{provider:"ollama-cloud",model:"gemma4:31b",message:"hello"});
      assert.equal(r.status,status);
      const data=await r.json();assert.match(data.error,new RegExp("HTTP "+status));assert.match(data.error,new RegExp(pattern));assert.doesNotMatch(data.error,/secret/);
    }
  }finally{globalThis.fetch=previous;}
});
test.after(()=>{globalThis.fetch=originalFetch;server.close();});


test("OpenRouter streaming and nonstreaming preserve distinct credit, access and rate-limit errors",async()=>{
 const before=globalThis.fetch;
 try{
 for(const [status,pattern] of [[402,/credits/],[403,/denied access/],[429,/rate limit/]]){
   globalThis.fetch=async(url,opts)=>String(url).endsWith("/chat/completions")?Response.json({error:{message:"private upstream body"}},{status}):before(url,opts);
   for(const stream of [false,true]){
    const r=await post("/api/chat",{provider:"openrouter",model:"test/free:free",message:"hello",stream});
    const data=await r.json();assert.equal(r.status,status);assert.match(data.error,pattern);assert.doesNotMatch(data.error,/private upstream body/);
   }
 }
 }finally{globalThis.fetch=before;}
});
