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
