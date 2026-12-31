import test from "node:test";
import assert from "node:assert/strict";
process.env.VERCEL="1";
const {default:app}=await import("../server/index.mjs");
const server=app.listen(0,"127.0.0.1");await new Promise(r=>server.once("listening",r));
const base=`http://127.0.0.1:${server.address().port}`,original=globalThis.fetch;
const fixtures=[
 {provider:"openai",model:"gpt-4.1-mini",catalog:"https://api.openai.com/v1/models",chat:"https://api.openai.com/v1/chat/completions",keyHeader:"authorization",list:{data:[{id:"gpt-4.1-mini"}]},reply:{choices:[{message:{content:"नमस्ते friend"}}],usage:{prompt_tokens:7,completion_tokens:3}}},
 {provider:"anthropic",model:"claude-sonnet-4-6",catalog:"https://api.anthropic.com/v1/models?limit=1000",chat:"https://api.anthropic.com/v1/messages",keyHeader:"x-api-key",list:{data:[{id:"claude-sonnet-4-6",display_name:"Claude"}]},reply:{content:[{type:"text",text:"नमस्ते friend"}],usage:{input_tokens:7,output_tokens:3}}},
 {provider:"google",model:"gemini-2.5-flash",catalog:"https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000",chat:"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",keyHeader:"x-goog-api-key",list:{models:[{name:"models/gemini-2.5-flash",displayName:"Gemini",supportedGenerationMethods:["generateContent"]}]},reply:{candidates:[{content:{parts:[{text:"नमस्ते friend"}]}}],usageMetadata:{promptTokenCount:7,candidatesTokenCount:3}}},
];
for(const f of fixtures){
 test(`${f.provider}: authenticated catalog, request shape, multilingual voice system and usage`,async()=>{
  const seen=[];globalThis.fetch=async(url,opts)=>{
   if(String(url).startsWith(base))return original(url,opts);
   const target=String(url);seen.push(target);
   const headers=new Headers(opts.headers);assert.equal(headers.get(f.keyHeader),f.keyHeader==="authorization"?"Bearer fixture-key":"fixture-key");
   assert.equal(opts.redirect,"error");if(target===f.catalog)return Response.json(f.list);
   assert.equal(target,f.chat);const body=JSON.parse(opts.body);assert.ok(!JSON.stringify(body).includes("fixture-key"));
   const system=f.provider==="google"?body.systemInstruction.parts[0].text:f.provider==="anthropic"?body.system:body.messages[0].content;
   assert.match(system,/spoken conversation/);assert.match(system,/Hinglish/);assert.match(system,/untrusted reference data/);
   return Response.json(f.reply);
  };
  const post=(route,body)=>original(base+route,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer fixture-key"},body:JSON.stringify(body)});
  let r=await post("/api/models",{provider:f.provider});assert.equal(r.status,200);assert.equal((await r.json()).models[0].id,f.model);
  r=await post("/api/chat",{model:f.model,provider:f.provider,message:"नमस्ते, explain networks",history:[],voice:true});assert.equal(r.status,200,await r.clone().text());const data=await r.json();assert.equal(data.answer,"नमस्ते friend");assert.equal(data.usage.inputTokens,7);assert.equal(data.usage.outputTokens,3);assert.deepEqual(seen,[f.catalog,f.chat]);
 });
}
test.after(()=>{globalThis.fetch=original;server.close();});
