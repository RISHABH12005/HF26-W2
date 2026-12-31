import test from "node:test";
import assert from "node:assert/strict";
import {autoPublicPayloads} from "../src/ui/auto-public.ts";
import {requestedMedia} from "../src/ui/chat-capability.ts";
import {folderAttachment} from "../src/ui/attachments.ts";
import {recognitionNeedsConsent,speechError,speechText,playbackVoice,availablePlaybackLanguages} from "../src/ui/speech-input.ts";
import {parseFlowchart,layoutFlowchart} from "../src/ui/flowchart.ts";

test("automatically route on Send for public links and explicit search, not normal coding questions",()=>{
  assert.deepEqual(autoPublicPayloads("Hello"),[]);
  assert.deepEqual(autoPublicPayloads("Explain how to search arrays in Python"),[]);
  assert.deepEqual(autoPublicPayloads("Write code with `https://example.com`"),[]);
  assert.deepEqual(autoPublicPayloads("Read https://github.com/user/project#readme"),[{kind:"github",url:"https://github.com/user/project"}]);
  assert.deepEqual(autoPublicPayloads("Compare https://example.com and https://example.org"),[{kind:"website",url:"https://example.com/"},{kind:"website",url:"https://example.org/"}]);
  assert.deepEqual(autoPublicPayloads("Search the web for Python official docs"),[{kind:"search",query:"Search the web for Python official docs"}]);
  assert.deepEqual(autoPublicPayloads("इंटरनेट पर खोज करो"),[{kind:"search",query:"इंटरनेट पर खोज करो"}]);
  assert.deepEqual(autoPublicPayloads("Search for robotics on Wikipedia"),[{kind:"wikipedia",query:"Search for robotics on Wikipedia"}]);
  assert.deepEqual(autoPublicPayloads("Don't read https://example.com"),[]);
  assert.deepEqual(autoPublicPayloads("Crawl API docs https://example.com/docs/"),[{kind:"crawl",url:"https://example.com/docs/"}]);
});
test("no secret query, private URL, or unbounded public link inputs",()=>{
  for(const text of ["https://name:pass@example.com", "https://example.com?token=abc", "http://localhost:1234", "https://localhost/", "https://example.com:3333", "Search online password=abc", "https://a.com https://b.com https://c.com https://d.com"]){
    assert.throws(()=>autoPublicPayloads(text),undefined,text);
  }
});
test("folder attachment contains relative paths, readable excerpts, honest omissions",async()=>{
  const file=new File(["alpha"],"alpha.txt"),binary=new File(["binary"],"unknown.exe");
  let calls=[];
  const source=await folderAttachment([{path:"QA/alpha.txt",file},{path:"QA/unknown.exe",file:binary}], "", "", new AbortController().signal,async f=>{
    calls.push(f.name);return {kind:"file",text:await f.text(),label:f.name,truncated:false};
  });
  assert.deepEqual(calls,["alpha.txt"]);assert.equal(source.label,"Folder · QA");assert.ok(source.text.includes("QA/alpha.txt")&&source.text.includes("alpha")&&source.text.includes("1 not read"));assert.equal(source.truncated,true);
  await assert.rejects(folderAttachment([],"","",new AbortController().signal),/no files/);
});
test("online microphone consent not assumed, meaningful fallback messages, combine recognition results",()=>{
  assert.equal(recognitionNeedsConsent({},false),true);
  assert.equal(recognitionNeedsConsent({processLocally:false},false),false);
  assert.equal(recognitionNeedsConsent({},true),false);
  assert.equal(speechText({results:[[{transcript:"hello"}],[{transcript:"world"}]]}),"hello world");
  assert.match(speechError("network"),/Brave.*Win\+H/);
});
test("flowcharts parse bounded safe subset and reject active markup or unsupported syntax",()=>{
  const chart=parseFlowchart("flowchart TD\nA[Start] --> B{Decision}\nB -->|Yes| C[Finish]");
  assert.equal(chart.nodes.length,3);assert.equal(chart.edges.length,2);
  assert.equal(chart.nodes[1].shape,"decision");assert.equal(layoutFlowchart(chart).positions.length,3);
  assert.equal(parseFlowchart("flowchart TD\nA[Start] --> B[<img src=x>]"),null);
  assert.equal(parseFlowchart("flowchart TD\nA --> B\nclick A https://evil.example"),null);
  assert.equal(parseFlowchart("sequenceDiagram\nA --> B"),null);
});
test("media generation unsupported is explicit without blocking normal coding or analysis",()=>{
  assert.equal(requestedMedia("Generate an image of a mountain"),"image");
  assert.equal(requestedMedia("Make a short video of a robot"),"video");
  assert.equal(requestedMedia("Create Python code for a video"),undefined);
  assert.equal(requestedMedia("Analyze this image"),undefined);
});

test("playback prefers local exact voices and never uses an online voice without consent",()=>{
 const remote={lang:"hi-IN",localService:false},english={lang:"en-US",localService:true},indian={lang:"en-IN",localService:true};
 assert.equal(playbackVoice([remote,english],"hi-IN"),undefined);
 assert.equal(playbackVoice([remote,english],"hi-IN",true),remote);
 assert.equal(playbackVoice([english,indian],"en-IN"),indian);
 assert.equal(playbackVoice([english],"en-IN"),english);
 assert.deepEqual(availablePlaybackLanguages([remote,english],"hi-IN"),["en-IN"]);
});

import {detectedPlaybackLanguage} from "../src/ui/speech-input.ts";
import {readFileSync} from "node:fs";
test("auto speech preserves Hindi, English, Hinglish and detected language instead of forcing English",()=>{
 assert.equal(detectedPlaybackLanguage("नमस्ते, how can I help?","en"),"hi-IN");
 assert.equal(detectedPlaybackLanguage("Aap kaise hain?","hi"),"hi-IN");
 assert.equal(detectedPlaybackLanguage("Hello","en"),"en-IN");
 assert.equal(detectedPlaybackLanguage("Bonjour","fr"),"fr");
 assert.equal(detectedPlaybackLanguage("Hola",undefined,"es-ES"),"es-ES");
 const app=readFileSync(new URL("../src/ui/App.tsx",import.meta.url),"utf8");
 assert.match(app,/Automatically respond in the language and writing style of the latest user question before source excerpts/);
 assert.match(app,/voice\.start\(onlineSpeech,voiceLang,remote,language\)/);
 assert.doesNotMatch(app,/onStart=\{\(language,remote\)=>\{setVoiceLang/);
 const hook=readFileSync(new URL("../src/ui/useVoiceConversation.ts",import.meta.url),"utf8");
 assert.match(hook,/addEventListener\?\.\("voiceschanged"/);
});
