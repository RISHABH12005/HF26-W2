import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolveApiProvider, compatibleEndpoint, customModels, customChat, providerUsageScope} from "../src/ui/custom-provider.ts";
import {recordUsage,emptyUsage,providerUsage} from "../src/ui/providers.ts";
test("typed names resolve known integrations; arbitrary names use compatible protocol",()=>{
  for(const [name,kind] of [["OpenAI","openai"],[" Claude ","anthropic"],["Gemini","google"],["Google Gemini","google"],["Open Router","openrouter"],["DeepSeek","compatible"],["My custom model server","compatible"]])
    assert.equal(resolveApiProvider(name),kind);
  const app=readFileSync(new URL("../src/ui/App.tsx",import.meta.url),"utf8");
  assert.match(app,/<label>Provider name<input/);
  assert.doesNotMatch(app,/<label>Provider<select/);
  assert.match(app,/setProviderKind\(resolveApiProvider\(value\)\)/);
  assert.match(app,/function editProviderEndpoint\(value:string\)\{\s*resetConnection\(\);setCompatibleUrl\(value\);setProviderApiKey\(""\)/);
});
test("custom endpoints accept HTTPS and local HTTP, reject insecure or credential-bearing URLs",()=>{
  assert.deepEqual(compatibleEndpoint("https://example.com/openai/v1/"),{base:"https://example.com/openai/v1",loopback:false});
  assert.deepEqual(compatibleEndpoint("http://localhost:1234/v1"),{base:"http://localhost:1234/v1",loopback:true});
  assert.equal(compatibleEndpoint("https://example.com").base,"https://example.com");
  for(const u of ["http://example.com/v1","https://user:pass@example.com/v1","https://example.com/v1?key=x","https://example.com/v1#fragment","file:///tmp","https://example.com\\v1","http://localhost.evil.test/v1"])assert.throws(()=>compatibleEndpoint(u));
});
test("models are discovered at the explicitly configured endpoint, no proxy or redirects",async()=>{
  const models=await customModels("https://example.com/openai/v1","key",async(url,options)=>{
    assert.equal(url,"https://example.com/openai/v1/models");
    assert.equal(options.method,"GET");
    assert.equal(options.headers.Authorization,"Bearer key");
    assert.equal(options.credentials,"omit");
    assert.equal(options.redirect,"error");
    assert.equal(options.cache,"no-store");
    return Response.json({data:[{id:"my-model"},{id:"my-model"},{id:null}]});
  });
  assert.deepEqual(models,[{id:"my-model",label:"my-model",price:null,billing:"unknown"}]);
  await assert.rejects(customModels("https://example.com/v1","",()=>assert.fail("no network call")),/Enter your API key/);
  await assert.rejects(customModels("http://example.com","key",()=>assert.fail("no network call")),/HTTPS/);
  await assert.rejects(customModels("https://example.com","key",async()=>Response.json({error:"key"}, {status:401})),/HTTP 401/);
  await assert.rejects(customModels("https://example.com","key",async()=>{throw Error("CORS")}),/local companion/);
});
test("custom local endpoint accepts no API key, and chat preserves reported usage",async()=>{
  await customModels("http://127.0.0.1:1234/v1","",async(url,options)=>{
    assert.equal(options.targetAddressSpace,"loopback");
    assert.equal(options.headers.Authorization,undefined);
    return Response.json({data:[{id:"qwen"}]});
  });
  const data=await customChat("https://example.com/v1","key","foo",[{role:"user",content:"hi"}],async(url,opts)=>{
    assert.equal(url,"https://example.com/v1/chat/completions");
    assert.equal(opts.method,"POST");
    assert.equal(opts.redirect,"error");
    assert.deepEqual(JSON.parse(opts.body),{model:"foo",messages:[{role:"user",content:"hi"}],stream:false});
    return Response.json({choices:[{message:{content:"hello"}}],usage:{prompt_tokens:17,completion_tokens:6}});
  });
  assert.deepEqual(data,{answer:"hello",model:"foo",usage:{inputTokens:17,outputTokens:6,costUsd:null}});
  const controller=new AbortController();
  await assert.rejects(customChat("https://example.com","key","foo",[],async(_u,opts)=>{controller.abort();opts.signal.throwIfAborted();},controller.signal),{name:"AbortError"});
});
test("usage remains separate by custom name and endpoint",()=>{
  const a=providerUsageScope("compatible","DeepSeek","https://example.com/v1");
  const b=providerUsageScope("compatible","Other","https://example.com/v1");
  const c=providerUsageScope("compatible","DeepSeek","https://another.example/v1");
  assert.equal(a,providerUsageScope("compatible","deepseek","https://example.com/v1/"));
  assert.notEqual(a,b);assert.notEqual(a,c);
  let usage=recordUsage(emptyUsage(),a,"model",14,6,null);
  usage=recordUsage(usage,b,"model",9,2,null);
  assert.equal(providerUsage(usage,a).inputTokens,14);
  assert.equal(providerUsage(usage,c).requests,0);
});
