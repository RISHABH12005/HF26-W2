import test from "node:test";
import assert from "node:assert/strict";
import { retrieveSources, bridgeRequest } from "../src/ui/tools.ts";

test("retrieval ranks relevant snippets, caps context, and includes labels", () => {
  const sources = [{id:"1",label:"manual.pdf",text:"irrelevant ".repeat(5000)+"Pixhawk uses MAVLink telemetry. ".repeat(30),kind:"file",truncated:false},
    {id:"2",label:"repo",text:"MAVLink is used for robotics.",kind:"github",truncated:false}];
  const r = retrieveSources(sources,"Explain Pixhawk MAVLink telemetry",4500);
  assert.ok(r.text.length <= 4500);
  assert.match(r.text,/Pixhawk uses MAVLink/);
  assert.deepEqual(r.labels,["[S1] manual.pdf","[S2] repo"]);
});
test("companion requests never leave loopback or follow redirects",async()=>{
  await assert.rejects(bridgeRequest("health","",{}),/session token/);
  let called = false;
  await bridgeRequest("health","secret",{},async(url, options)=>{
    called=true;
    assert.equal(url,"http://127.0.0.1:8765/health");
    assert.equal(options.credentials,"omit");
    assert.equal(options.redirect,"error");
    assert.equal(options.headers.Authorization,"Bearer secret");
    assert.equal(options.targetAddressSpace,"loopback");
    return Response.json({ok:true});
  });
  assert.ok(called);
});


test("companion chat propagates cancellation without claiming a network failure",async()=>{
  const control=new AbortController();
  await assert.rejects(bridgeRequest("ollama/chat","secret",{model:"qwen"},async(_url,opts)=>{
    control.abort();opts.signal.throwIfAborted();
  },control.signal),{name:"AbortError"});
});

import {attachment, webPayload} from "../src/ui/attachments.ts";

test("plain paste stays inert and only the selected tool gets a request",()=>{
  assert.equal(webPayload("off","https://example.com"),undefined);
  assert.deepEqual(webPayload("website","Read https://github.com/user/project#readme"),{kind:"github",url:"https://github.com/user/project"});
  assert.throws(()=>webPayload("website","https://name@example.com"));
  assert.throws(()=>webPayload("website","https://example.com https://example.org"));
  assert.deepEqual(webPayload("wikipedia","test"),{kind:"wikipedia",query:"test"});
  assert.throws(()=>webPayload("search","x".repeat(301)));
});

test("text and captions stay local and media requires the companion",async()=>{
  const read=(name,content)=>attachment(new File([content],name),"","",new AbortController().signal);
  assert.match((await read("captions.srt","00:00:01 --> 00:00:02\nHello")).text,/Hello/);
  assert.equal((await read("sample.txt","x".repeat(60001))).truncated,true);
  await assert.rejects(read("clip.webm",""),/companion/);
  await assert.rejects(read("data.exe",""),/Choose/);
});

test("search result labels retain source URLs without accepting executable links",()=>{
  const result=retrieveSources([{kind:"website",label:"Search: query",text:"One\nhttps://example.org/\nDetails\n\nTwo\njavascript:noop\nOther"}],"query");
  assert.deepEqual(result.labels,["[S1] Search: query\nhttps://example.org/"]);
});
