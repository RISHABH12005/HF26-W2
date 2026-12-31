import test from "node:test";
import assert from "node:assert/strict";
import { isLocalOrigin, localDevice, LOCAL_DEVICE } from "../server/local-device.mjs";
const req = (origin, action="models", body={}) => ({get:k=>k==="host"?"127.0.0.1:3000":origin, is:()=>true, params:{action},body});
const res = () => ({statusCode:200,status(n){this.statusCode=n;return this},json(value){this.value=value;return this},sendStatus(n){this.statusCode=n;return this}});
test("device parameter is disabled by default and validates exact local origin",()=>{
  assert.equal(LOCAL_DEVICE,false);
  assert.equal(isLocalOrigin(req("https://evil.example"),3000),false);
  assert.equal(isLocalOrigin(req("http://127.0.0.1:3000"),3000),true);
});
test("foreign origin blocked before any upstream request",async()=>{
  const response=res();
  await localDevice(req("https://evil.example"),response,3000,async()=>{throw Error("must not call network")});
  assert.equal(response.statusCode,403);
});
test("local chat uses fixed routes and real runtime context",async()=>{
  const response=res(),calls=[];
  await localDevice(req("http://127.0.0.1:3000","chat",{model:"demo:7b",messages:[{role:"user",content:"hello"}]}),response,3000,async(url,opts)=>{
    calls.push(url);
    assert.equal(opts.redirect,"error");
    if(url.endsWith("/api/chat"))return Response.json({message:{content:"hi"},prompt_eval_count:100,eval_count:20});
    return Response.json({models:[{name:"demo:7b",context_length:4096}]});
  });
  assert.deepEqual(calls,["http://127.0.0.1:11434/api/chat","http://127.0.0.1:11434/api/ps"]);
  assert.equal(response.value.context_length,4096);
});


import {EventEmitter} from "node:events";
test("local stop unloads only the selected model",async()=>{
  const response=res();
  await localDevice(req("http://127.0.0.1:3000","stop",{model:"qwen:7b"}),response,3000,async(url,opts)=>{
    assert.equal(url,"http://127.0.0.1:11434/api/generate");
    assert.deepEqual(JSON.parse(opts.body),{model:"qwen:7b",keep_alive:0,stream:false});
    return Response.json({done:true,done_reason:"unload"});
  });
  assert.deepEqual(response.value,{done:true});
});
test("local chat disconnect cancels upstream generation",async()=>{
  const response=Object.assign(new EventEmitter(),res());
  await localDevice(req("http://127.0.0.1:3000","chat",{model:"qwen",messages:[]}),response,3000,async(_url,opts)=>{
    response.emit("close");opts.signal.throwIfAborted();
  });
  assert.equal(response.value,undefined);
  assert.equal(response.listenerCount("close"),0);
});
test("local device forwards native partial stream and final context without fake chunks",async()=>{
  let release;const events=[];
  const response=Object.assign(new EventEmitter(),res(),{
    set(){return this},flushHeaders(){this.headersSent=true;},write(value){const event=JSON.parse(value);events.push(event);if(event.kind==="delta"&&event.text==="first")release();},end(value){events.push(JSON.parse(value));this.writableEnded=true;}
  });
  await localDevice(req("http://127.0.0.1:3000","chat",{model:"demo:7b",messages:[{role:"user",content:"hi"}],stream:true}),response,3000,async(url,opts)=>{
    if(url.endsWith("/api/ps"))return Response.json({models:[{name:"demo:7b",context_length:4096}]});
    assert.equal(JSON.parse(opts.body).stream,true);const enc=new TextEncoder();
    return new Response(new ReadableStream({start(c){c.enqueue(enc.encode('{"message":{"content":"first"},"done":false}\n'));release=()=>{c.enqueue(enc.encode('{"message":{"content":" last"},"done":true,"prompt_eval_count":4,"eval_count":2}\n'));c.close();};}}),{headers:{"content-type":"application/x-ndjson"}});
  });
  assert.deepEqual(events.slice(0,2),[{kind:"delta",text:"first"},{kind:"delta",text:" last"}]);
  assert.equal(events[2].kind,"done");assert.equal(events[2].data.context_length,4096);assert.equal(events[2].data.message.content,"first last");
});
