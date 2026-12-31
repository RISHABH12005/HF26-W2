import test from "node:test";
import assert from "node:assert/strict";
import {cloudSpeechProvider,cloudTranscribe} from "../src/ui/cloud-speech.ts";
process.env.VERCEL="1";
const {default:app}=await import("../server/index.mjs");
const server=app.listen(0,"127.0.0.1");await new Promise(r=>server.once("listening",r));
const base=`http://127.0.0.1:${server.address().port}`,original=globalThis.fetch;
const post=(route,body)=>original(base+route,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer qa-speech-key"},body:JSON.stringify(body)});
test("unknown providers and unapproved audio never reach any upstream",async()=>{
 globalThis.fetch=async()=>assert.fail("unexpected external call");
 const valid={provider:"openai",model:"whisper-1",audio:"YWJj",mime:"audio/webm"};
 for(const payload of [valid,{...valid,provider:"https://evil.example",consent:true},{...valid,model:"gpt-4.1",consent:true},{...valid,mime:"text/html",consent:true}])assert.equal((await post("/api/speech/transcribe",payload)).status,400);
 assert.equal(cloudSpeechProvider("compatible","https://api.groq.com/openai/v1"),"groq");assert.equal(cloudSpeechProvider("compatible","https://api.groq.com.evil.example/openai/v1"),null);
 await assert.rejects(cloudTranscribe({provider:"openai",model:"whisper-1",key:"qa",allowed:false},{audio:"YWJj",mime:"audio/wav"},new AbortController().signal,()=>assert.fail("network without consent")),/explicit permission/);
});
for(const [provider,url,model] of [["openai","https://api.openai.com/v1","whisper-1"],["openrouter","https://openrouter.ai/api/v1","openai/whisper-large-v3"],["groq","https://api.groq.com/openai/v1","whisper-large-v3"]]){
 test(`${provider} speech catalog and transcription preserve auto-detected language`,async()=>{
  globalThis.fetch=async(u,opts)=>{
   assert.equal(new Headers(opts.headers).get("authorization"),"Bearer qa-speech-key");assert.equal(opts.redirect,"error");
   if(u.endsWith("/models")){assert.equal(u,url+(provider==="openrouter"?"/audio/transcriptions/models":"/models"));return Response.json({data:[{id:model}]});}
   assert.equal(u,url+"/audio/transcriptions");const form=opts.body;assert.equal(form.get("model"),model);assert.equal(form.get("language"),null);assert.equal(await form.get("file").text(),"abc");return Response.json({text:"नमस्ते hello",language:"hi"});
  };
  const catalog=await post("/api/speech/models",{provider});assert.equal(catalog.status,200);assert.deepEqual((await catalog.json()).models,[model]);
  const r=await post("/api/speech/transcribe",{provider,model,mime:"audio/webm",audio:"YWJj",consent:true});assert.equal(r.status,200);assert.deepEqual(await r.json(),{text:"नमस्ते hello",language:"hi",engine:"cloud-transcription"});
 });
}
test.after(()=>{globalThis.fetch=original;server.close();});
