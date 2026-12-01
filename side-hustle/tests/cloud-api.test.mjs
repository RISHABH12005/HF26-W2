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
  if (url.endsWith("/key")) return Response.json({data:{limit:10,limit_remaining:8,limit_reset:"monthly",is_free_tier:false}});
  if (url.endsWith("/models")) return Response.json({data:[
    {id:"test/free:free",name:"Free Model",architecture:{input_modalities:["text"],output_modalities:["text"]},pricing:{prompt:"0",completion:"0"}},
    {id:"test/paid",name:"Paid Model",architecture:{input_modalities:["text"],output_modalities:["text"]},pricing:{prompt:"0.000002",completion:"0.000004"}},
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
  assert.equal(result.models.length,2);
  assert.deepEqual(result.models[0],{id:"test/free:free",label:"Free Model",price:{inputPerMillion:0,outputPerMillion:0},billing:"free"});
  assert.equal(result.models[1].price.outputPerMillion,4);
  assert.equal(result.quota.remaining,8);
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
test.after(()=>{globalThis.fetch=originalFetch;server.close();});

