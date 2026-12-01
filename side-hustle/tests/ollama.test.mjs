import test from "node:test";
import assert from "node:assert/strict";
import { discoverOllama, ollamaCandidates, ollamaFetch, loopbackPermission } from "../src/ui/ollama.ts";

test("model discovery falls back to IPv4 and accepts the model field as well as name", async () => {
  const calls = [];
  const result = await discoverOllama("http://localhost:11434", async (url, options) => {
    calls.push({url, options});
    if (url.includes("localhost")) throw new TypeError("network failed");
    return Response.json({models:[{model:"qwen3:8b"},{name:"llama3.2"},{name:"llama3.2"},{name:""}]});
  });
  assert.equal(result.baseUrl,"http://127.0.0.1:11434");
  assert.deepEqual(result.models.map(m=>m.id),["qwen3:8b","llama3.2"]);
  assert.equal(calls.length,2);
  for (const {options} of calls) {
    assert.equal(options.targetAddressSpace,"loopback");
    assert.equal(options.credentials,"omit");
    assert.equal(options.redirect,"error");
    assert.equal(options.mode,"cors");
  }
});
test("candidate list preserves custom port and only tries loopback hosts", () => {
  assert.deepEqual(ollamaCandidates("http://127.0.0.1:11500"),["http://127.0.0.1:11500","http://localhost:11500","http://[::1]:11500"]);
  assert.throws(()=>ollamaCandidates("https://example.com"));
});
test("denied browser permission stops retries with clear instructions", async () => {
  let attempts = 0;
  await assert.rejects(discoverOllama("http://localhost:11434",async()=>{attempts++;throw new TypeError("denied")},{query:async()=>({state:"denied"})}),/loopback access is blocked/);
  assert.equal(attempts,1);
});
test("reports origin rejection, empty model lists and invalid API responses", async () => {
  await assert.rejects(discoverOllama("http://localhost:11434",async()=>new Response("",{status:403})),/website origin/);
  await assert.rejects(discoverOllama("http://localhost:11434",async()=>Response.json({models:[]})),/no models are installed/);
  await assert.rejects(discoverOllama("http://localhost:11434",async()=>Response.json({hello:"world"})),/did not return an Ollama model list/);
});
test("chat uses secure loopback request mode and never retries POST", async () => {
  let attempts = 0;
  await assert.rejects(ollamaFetch("http://127.0.0.1:11434","/api/chat",{method:"POST",body:"{}"},async(url,options)=>{
    attempts++;
    assert.equal(url,"http://127.0.0.1:11434/api/chat");
    assert.equal(options.targetAddressSpace,"loopback");
    assert.equal(options.method,"POST");
    assert.equal(options.body,"{}");
    throw new TypeError("disconnected");
  }),/disconnected/);
  assert.equal(attempts,1);
});
test("older browsers fall back to legacy permission names and unsupported browsers are tolerated", async () => {
  assert.equal(await loopbackPermission({query:async({name})=>{if (name==="loopback-network")throw new TypeError();return {state:"granted"};}}),"granted");
  assert.equal(await loopbackPermission({query:async()=>{throw new TypeError();}}),"unknown");
});


import { runtimeContext, deviceRequest, ollamaRuntimeContext } from "../src/ui/ollama.ts";
test("read actual loaded context and never guess from another model",async()=>{
  assert.equal(runtimeContext({models:[{name:"qwen:latest",context_length:4096}]},"qwen"),4096);
  assert.equal(runtimeContext({models:[{name:"qwen:latest",context_length:4096}]},"other"),null);
  assert.equal(runtimeContext({models:[{name:"qwen:latest",size:4096}]},"qwen"),null);
  assert.equal(await ollamaRuntimeContext("http://127.0.0.1:11434","qwen",async()=>Response.json({models:[{model:"qwen:latest",context_length:8192}]})),8192);
});
test("local device chat goes only to same origin endpoint",async()=>{
  const result=await deviceRequest("chat",{model:"qwen",messages:[]},async (url,options)=>{
    assert.equal(url,"/api/device/ollama/chat");
    assert.equal(options.redirect,"error");
    assert.equal(options.method,"POST");
    return Response.json({message:{content:"ok"},prompt_eval_count:3,eval_count:2,context_length:4096});
  });
  assert.equal(result.context_length,4096);
});


import {unloadOllama} from "../src/ui/ollama.ts";
test("unload uses a single local model and requires Ollama confirmation",async()=>{
  await unloadOllama("http://127.0.0.1:11434","qwen:7b",async(url,opts)=>{
    assert.equal(url,"http://127.0.0.1:11434/api/generate");
    assert.deepEqual(JSON.parse(opts.body),{model:"qwen:7b",keep_alive:0,stream:false});
    assert.equal(opts.redirect,"error");
    return Response.json({done:true,done_reason:"unload"});
  });
  await assert.rejects(unloadOllama("http://127.0.0.1:11434","qwen",async()=>Response.json({done:true})),/did not confirm/);
});
test("device request propagates AbortSignal",async()=>{
  const c=new AbortController();
  await assert.rejects(deviceRequest("chat",{model:"qwen"},async(_url,opts)=>{
    c.abort();opts.signal.throwIfAborted();
  },c.signal),{name:"AbortError"});
});
