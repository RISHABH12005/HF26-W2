import test from "node:test";
import assert from "node:assert/strict";
import {consumeChatResponse,consumeDirectStream} from "../src/ui/stream-response.ts";
import {customChat} from "../src/ui/custom-provider.ts";
process.env.VERCEL="1";
const {default:app}=await import("../server/index.mjs");
const server=app.listen(0,"127.0.0.1");await new Promise(r=>server.once("listening",r));
const base="http://127.0.0.1:"+server.address().port,original=globalThis.fetch;
const sse=obj=>"data: "+(typeof obj==="string"?obj:JSON.stringify(obj))+"\r\n\r\n";
const nd=obj=>JSON.stringify(obj)+"\n";
const fixtures=[
  {provider:"openai",model:"gpt-4.1-mini",path:"https://api.openai.com/v1/chat/completions",key:"authorization",first:sse({choices:[{delta:{content:"नमस्ते "}}]}),rest:sse({choices:[{delta:{content:"friend"},finish_reason:"stop"}]})+sse({choices:[],usage:{prompt_tokens:7,completion_tokens:3}})+sse("[DONE]")},
  {provider:"openrouter",model:"openai/gpt-4.1-mini",path:"https://openrouter.ai/api/v1/chat/completions",key:"authorization",first:sse({choices:[{delta:{content:"नमस्ते ",reasoning:"not visible"}}]}),rest:sse({choices:[{delta:{content:"friend"},finish_reason:"stop"}],usage:{prompt_tokens:7,completion_tokens:3,cost:0.0001}})+sse("[DONE]")},
  {provider:"anthropic",model:"claude-sonnet-4-6",path:"https://api.anthropic.com/v1/messages",key:"x-api-key",first:sse({type:"message_start",message:{usage:{input_tokens:7,output_tokens:1}}})+sse({type:"content_block_delta",delta:{type:"thinking_delta",thinking:"not visible"}})+sse({type:"content_block_delta",delta:{type:"text_delta",text:"नमस्ते "}}),rest:sse({type:"content_block_delta",delta:{type:"text_delta",text:"friend"}})+sse({type:"message_delta",usage:{output_tokens:3}})+sse({type:"message_stop"})},
  {provider:"google",model:"gemini-2.5-flash",path:"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse",key:"x-goog-api-key",first:sse({candidates:[{content:{parts:[{text:"not visible",thought:true},{text:"नमस्ते "}]}}]}),rest:sse({candidates:[{content:{parts:[{text:"friend"}]},finishReason:"STOP"}],usageMetadata:{promptTokenCount:7,candidatesTokenCount:2,thoughtsTokenCount:1}})},
  {provider:"ollama-cloud",model:"gpt-oss:120b-cloud",path:"https://ollama.com/api/chat",key:"authorization",first:nd({message:{content:"नमस्ते "},done:false}),rest:nd({message:{content:"friend"},done:false})+nd({message:{content:""},done:true,prompt_eval_count:7,eval_count:3}),nd:true}
];
for(const f of fixtures)test(f.provider+" forwards actual partial text before completion and reported usage",async()=>{
  let release,called=0;
  globalThis.fetch=async(url,opts)=>{
    if(String(url).startsWith(base))return original(url,opts);
    if(String(url).endsWith("/key"))return Response.json({data:{limit:10,limit_remaining:9,is_free_tier:false}});
    assert.equal(String(url),f.path);called++;assert.equal(new Headers(opts.headers).get(f.key),f.key==="authorization"?"Bearer synthetic-key":"synthetic-key");
    const body=JSON.parse(opts.body);assert.equal(f.provider==="google"?body.model===undefined:body.model===f.model,true);assert.equal(opts.redirect,"error");assert.ok(f.provider==="google"||body.stream===true);
    const enc=new TextEncoder(),bytes=enc.encode(f.first);
    return new Response(new ReadableStream({start(controller){controller.enqueue(bytes.slice(0,bytes.length-6));controller.enqueue(bytes.slice(bytes.length-6));release=()=>{controller.enqueue(enc.encode(f.rest));controller.close();};}}),{headers:{"content-type":f.nd?"application/x-ndjson":"text/event-stream"}});
  };
  const controller=new AbortController(),signal=AbortSignal.any([controller.signal,AbortSignal.timeout(10000)]);
  try{
    const response=await original(base+"/api/chat",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer synthetic-key"},body:JSON.stringify({provider:f.provider,model:f.model,message:"Hello",stream:true}),signal});
    assert.equal(response.status,200);assert.match(response.headers.get("content-type"),/application\/x-ndjson/);
    let shown="";const result=await consumeChatResponse(response,signal,text=>{shown+=text;if(shown==="नमस्ते ")release();});
    assert.equal(called,1);assert.equal(shown,"नमस्ते friend");assert.equal(result.answer,shown);
    assert.equal(result.usage.inputTokens,7);assert.equal(result.usage.outputTokens,3);
    if(f.provider==="openrouter")assert.equal(result.usage.costUsd,0.0001);
  }finally{controller.abort();}
});
test("direct Ollama and compatible streams include only visible text; JSON fallback makes no retry",async()=>{
  const signal=new AbortController().signal;let shown="";
  const o=await consumeDirectStream(new Response(nd({message:{content:"hi"},done:false})+nd({message:{content:"!"},done:true,prompt_eval_count:2,eval_count:1}),{headers:{"content-type":"application/x-ndjson"}}),signal,"ollama",text=>shown+=text);
  assert.equal(shown,"hi!");assert.equal(o.message.content,shown);assert.equal(o.eval_count,1);
  shown="";let calls=0;
  const c=await customChat("https://example.com/v1","dummy","sample",[{role:"user",content:"hi"}],async(_,opts)=>{calls++;assert.equal(JSON.parse(opts.body).stream,true);return new Response(sse({choices:[{delta:{content:"hi"}}]})+sse({choices:[{delta:{content:"!"},finish_reason:"stop"}],usage:{prompt_tokens:2,completion_tokens:1}})+sse("[DONE]"),{headers:{"content-type":"text/event-stream"}});},signal,text=>shown+=text);
  assert.equal(calls,1);assert.equal(c.answer,shown);assert.equal(c.usage.outputTokens,1);
  const j=await customChat("https://example.com/v1","dummy","sample",[],async()=>{calls++;return Response.json({choices:[{message:{content:"not streamed"}}]});},signal,()=>assert.fail("No fabricated streaming"));
  assert.equal(calls,2);assert.equal(j.answer,"not streamed");
});
test("truncated streams fail rather than falsely persist completed responses",async()=>{
  const signal=new AbortController().signal;
  await assert.rejects(consumeChatResponse(new Response(nd({kind:"delta",text:"partial"}),{headers:{"content-type":"application/x-ndjson"}}),signal,()=>{}),/before completion/);
  await assert.rejects(consumeDirectStream(new Response(sse({choices:[{delta:{content:"partial"}}]}),{headers:{"content-type":"text/event-stream"}}),signal,"compatible",()=>{}),/before completion/);
});
test("client interruption propagates to upstream stream, without retry",async()=>{
  let cancelled;const observed=new Promise(resolve=>cancelled=resolve);let calls=0;
  globalThis.fetch=async(url,options)=>{
    if(String(url).startsWith(base))return original(url,options);
    calls++;
    return new Response(new ReadableStream({start(controller){
      controller.enqueue(new TextEncoder().encode(sse({choices:[{delta:{content:"partial"}}]})));
      options.signal.addEventListener("abort",()=>{cancelled();controller.error(new Error("cancelled"));},{once:true});
    }}),{headers:{"content-type":"text/event-stream"}});
  };
  const a=new AbortController();
  const r=await original(base+"/api/chat",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer synthetic-key"},body:JSON.stringify({provider:"openai",model:"gpt-4.1-mini",message:"hi",stream:true}),signal:a.signal});
  const reader=r.body.getReader();const first=await reader.read();assert.match(new TextDecoder().decode(first.value),/partial/);
  a.abort();await Promise.race([observed,new Promise((_,reject)=>setTimeout(()=>reject(Error("upstream remained open")),3000))]);assert.equal(calls,1);
});
test.after(()=>{globalThis.fetch=original;server.close();});
