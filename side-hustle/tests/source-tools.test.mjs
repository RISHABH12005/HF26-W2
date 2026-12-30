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

import {readPublicSource,companionRequired} from "../src/ui/public-sources.ts";
import {readAttachmentBatch} from "../src/ui/attachments.ts";
import {readOfficeEntries} from "../src/ui/readOffice.ts";
import {deflateRawSync,crc32} from "node:zlib";

test("explicit Wikipedia searches return verifiable URLs without credentials",async()=>{
  const result=await readPublicSource({kind:"wikipedia",query:"robotics"},"never send",undefined,async(url,options)=>{
    const u=new URL(url);
    assert.equal(u.origin,"https://en.wikipedia.org");
    assert.equal(u.searchParams.get("srsearch"),"robotics");
    assert.equal(options.credentials,"omit");
    assert.equal(options.redirect,"error");
    assert.equal(options.headers.Authorization,undefined);
    return Response.json({query:{search:[{pageid:42,title:"Robotics",snippet:"<b>robot</b> &amp; automation"}]}});
  });
  assert.match(result.text,/Robotics\nhttps:\/\/en.wikipedia.org\/\?curid=42\nrobot & automation/);
});

test("public GitHub returns repository and README, rejects untrusted paths",async()=>{
  const seen=[];
  const result=await readPublicSource({kind:"github",url:"https://github.com/user/project"},"never send",undefined,async(url,options)=>{
    seen.push(url);assert.equal(new URL(url).origin,"https://api.github.com");
    assert.equal(options.headers.Authorization,undefined);
    if(url.endsWith("/contents"))return Response.json([{type:"file",path:"README.md"}]);
    if(url.endsWith("/readme"))return Response.json({type:"file",encoding:"base64",content:btoa("Public README")});
    return Response.json({full_name:"user/project",default_branch:"main"});
  });
  assert.equal(seen.length,3);assert.match(result.text,/Public README/);
  for(const url of ["http://github.com/user/project","https://user@github.com/user/project","https://github.com.evil.test/user/project","https://github.com/user/project/blob/main/a%2fb"]){
    await assert.rejects(readPublicSource({kind:"github",url},"",undefined,()=>assert.fail("unexpected request")));
  }
  assert.equal(companionRequired({kind:"website",url:"https://example.org"}),true);
  assert.equal(companionRequired({kind:"wikipedia",query:"robotics"}),false);
  await assert.rejects(readPublicSource({kind:"wikipedia",query:"robotics"},"",undefined,async()=>new Response("x",{headers:{"content-length":"2000001"}})),/size limit/);
});

test("batch reports partial attachment errors and never returns an aborted batch",async()=>{
  const files=["one.txt","bad.exe","two.txt"].map(name=>new File(["content"],name));
  const good=await readAttachmentBatch(files,"","",new AbortController().signal);
  assert.deepEqual(good.attached.map(x=>x.file.name),["one.txt","two.txt"]);
  assert.match(good.failures[0],/^bad.exe:/);
  const controller=new AbortController();
  await assert.rejects(readAttachmentBatch(files,"","",controller.signal,async(file)=>{
    controller.abort();
    return {id:"test",kind:"file",label:file.name,text:"test",truncated:false};
  }),{name:"AbortError"});
});

function officeZip(name,xml,override={}){
  const data=Buffer.from(xml),n=Buffer.from(name),packed=deflateRawSync(data),crc=crc32(data);
  const local=Buffer.alloc(30),central=Buffer.alloc(46),end=Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(8,8);
  local.writeUInt32LE(crc,14);local.writeUInt32LE(packed.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(n.length,26);
  central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt16LE(override.flags??0,8);central.writeUInt16LE(8,10);
  central.writeUInt32LE(override.crc??crc,16);central.writeUInt32LE(packed.length,20);central.writeUInt32LE(override.size??data.length,24);central.writeUInt16LE(n.length,28);
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);end.writeUInt32LE(46+n.length,12);end.writeUInt32LE(30+n.length+packed.length,16);
  return new File([local,n,packed,central,n,end],"fixture.docx");
}
test("Office ZIP parser extracts only selected parts and rejects encrypted, corrupt or expanded entries",async()=>{
  const name="word/document.xml",xml="<document>Local marker</document>",select=x=>x===name;
  assert.equal((await readOfficeEntries(officeZip(name,xml),select)).get(name),xml);
  assert.equal((await readOfficeEntries(officeZip("../outside",xml),select)).size,0);
  await assert.rejects(readOfficeEntries(officeZip(name,xml,{crc:0}),select),/valid, unencrypted/);
  await assert.rejects(readOfficeEntries(officeZip(name,xml,{flags:1}),select),/valid, unencrypted/);
  await assert.rejects(readOfficeEntries(officeZip(name,xml,{size:1}),select),/extraction limit/);
  await assert.rejects(readOfficeEntries(officeZip(name,"<!DOCTYPE x>"),select),/valid, unencrypted/);
});
