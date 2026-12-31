import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
const require=createRequire(import.meta.url);
const bundle=buildSync({entryPoints:[fileURLToPath(new URL("../src/ui/ConversationScreen.tsx",import.meta.url))],bundle:true,write:false,format:"cjs",platform:"node",jsx:"automatic",external:["react","react-dom","lucide-react"]});
const mod={exports:{}};
new Function("require","module","exports",bundle.outputFiles[0].text)(require,mod,mod.exports);
const {MessageCard,ChatComposer,ConversationScreen,normalizeChatTitle}=mod.exports;
const copy=async()=>true;
function props(overrides={}){
  return {input:"",inputRef:{current:null},onChange(){},onKeyDown(){},onSend(){},onCommands(){},onInterrupt(){},sending:false,busy:false,generationStatus:"",slashMenu:null,messages:[],title:"Test chat",stopping:false,onCopy:copy,onNew(){},onHistory(){},onRename(){},...overrides};
}
function elements(node){
  if(Array.isArray(node))return node.flatMap(elements);
  if(!node||typeof node!=="object"||!node.props)return [];
  return [node,...elements(node.props.children)];
}
test("assistant renders real Markdown headings, lists, tables, code and source details",()=>{
  const content="### Heading\n\n**Bold**\n\n- One\n- Two\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\n```python\nprint('ok')\n```";
  const html=renderToStaticMarkup(createElement(MessageCard,{message:{role:"assistant",content,model:"qwen2.5:7b",sources:["[S1] Notes"]},onCopy:copy}));
  assert.match(html,/<h3>Heading<\/h3>/);
  assert.match(html,/<strong>Bold<\/strong>/);
  assert.match(html,/<li>One<\/li>/);
  assert.match(html,/<table>/);
  assert.match(html,/<pre><code class="language-python">/);
  assert.match(html,/aria-label="Copy code"/);
  assert.match(html,/aria-label="Copy message"/);
  assert.match(html,/<details class="chat-sources"/);
  assert.match(html,/aria-label="Model used for this reply: qwen2.5:7b"/);
  assert.doesNotMatch(html,/class="chat-model-tag"/);
});
test("model responses do not execute embedded HTML or load remote images",()=>{
  const content='<script>alert(1)</script>\n\n![tracking](https://example.com/pixel.png)\n\n[unsafe](javascript:alert(1)) [safe](https://example.com/)';
  const html=renderToStaticMarkup(createElement(MessageCard,{message:{role:"assistant",content},onCopy:copy}));
  assert.doesNotMatch(html,/<script|<img|href="javascript:|pixel\.png/);
  assert.match(html,/\[Image: tracking\]/);
  assert.match(html,/href="https:\/\/example.com\/" target="_blank" rel="noopener noreferrer"/);
});
test("user message stays literal, and chat screen has direct session and history actions",()=>{
  const html=renderToStaticMarkup(createElement(ConversationScreen,props({messages:[{role:"user",content:"**literal**"}]})));
  assert.match(html,/\*\*literal\*\*/);
  assert.match(html,/aria-label="New session"/);
  assert.match(html,/aria-label="Chat history"/);
  assert.match(html,/aria-label="Commands"/);
  assert.match(html,/aria-label="Rename conversation: Test chat"/);
  assert.doesNotMatch(html,/Agent mode|GitBranch|term-footer-meta/);
});
test("composer has only command and send controls and preserves draft",()=>{
  const calls=[];
  const el=ChatComposer(props({input:"draft",onCommands:()=>calls.push("commands"),onSend:()=>calls.push("send")}));
  const all=elements(el);
  assert.equal(all.find(e=>e.type==="textarea").props.value,"draft");
  assert.equal(all.find(e=>e.type==="select"),undefined);
  all.find(e=>e.props["aria-label"]==="Open commands").props.onClick();
  el.props.onSubmit({preventDefault(){}});
  assert.deepEqual(calls,["commands","send"]);
});
test("pending generation offers interrupt, with no duplicate send",()=>{
  let count=0;
  const el=ChatComposer(props({input:"draft",sending:true,busy:true,onInterrupt:()=>count++,onSend:()=>{throw Error("unexpected send");}}));
  const all=elements(el);
  assert.equal(all.find(e=>e.type==="select"),undefined);
  assert.equal(all.find(e=>e.props["aria-label"]==="Send message"),undefined);
  all.find(e=>e.props["aria-label"]==="Interrupt response").props.onClick();
  el.props.onSubmit({preventDefault(){}});
  assert.equal(count,1);
});

test("removed agent picker has no dialog, keyboard shortcut or hidden plan prompt",()=>{
  const app=readFileSync(new URL("../src/ui/App.tsx",import.meta.url),"utf8");
  assert.doesNotMatch(app,/Select agent|setPalette\("agents"\)|Plan mode:|Build \/ Plan agent picker/);
  assert.match(app,/event\.key === "Tab" && !event\.shiftKey && matchingSlash\.length/);
  assert.match(app,/case "model": if \(models\.length\) setPalette\("models"\)/);
});

test("desktop hides header actions, user label and composer toolbar while mobile retains controls",()=>{
  const css=readFileSync(new URL("../src/ui/styles.css",import.meta.url),"utf8");
  assert.match(css,/@media\(min-width:651px\)\{\s*\.chat-header-actions,\.chat-message\.user \.chat-message-heading,\.chat-footer \.welcome-controls\{display:none\}/);
  assert.match(css,/\.chat-footer \.chat-composer textarea\{min-height:96px/);
});
test("chat title rename validates the name and uses persisted session title state",()=>{
  assert.equal(normalizeChatTitle("  My  new   chat  "),"My new chat");
  assert.equal(normalizeChatTitle("   "),"");
  assert.equal(normalizeChatTitle("a".repeat(150)).length,120);
  const source=readFileSync(new URL("../src/ui/ConversationScreen.tsx",import.meta.url),"utf8");
  const app=readFileSync(new URL("../src/ui/App.tsx",import.meta.url),"utf8");
  assert.match(source,/onDoubleClick=\{begin\}/);
  assert.match(source,/finish\(event.key==="Enter",true\)/);
  assert.match(app,/title=\{sessionTitle\} onRename=\{setSessionTitle\}/);
  assert.match(app,/title:sessionTitle\|\|"Untitled chat"/);
});

test("simple Mermaid flowcharts render as bounded local SVG, unsupported syntax stays code",()=>{
  const supported="```mermaid\nflowchart TD\nA[Start] --> B[End]\n```";
  const html=renderToStaticMarkup(createElement(MessageCard,{message:{role:"assistant",content:supported},onCopy:copy}));
  assert.match(html,/aria-label="Flowchart"/);
  assert.match(html,/<svg/);
  assert.match(html,/Diagram source/);
  assert.match(html,/Copy code/);
  const unsupported="```mermaid\nflowchart TD\nA --> B\nclick A https://invalid.example\n```";
  const fallback=renderToStaticMarkup(createElement(MessageCard,{message:{role:"assistant",content:unsupported},onCopy:copy}));
  assert.match(fallback,/copyable source/);
  assert.doesNotMatch(fallback,/aria-label="Flowchart"/);
});

test("code reply has download, explicit JavaScript run and no automatic runner iframe",()=>{
 const html=renderToStaticMarkup(createElement(MessageCard,{message:{role:"assistant",content:"```javascript\nconsole.log(2+3)\n```\n\n```python\nprint(5)\n```"},onCopy:copy}));
 assert.equal((html.match(/aria-label="Download code"/g)||[]).length,2);assert.equal((html.match(/aria-label="Run JavaScript"/g)||[]).length,1);assert.doesNotMatch(html,/<iframe/);const src=readFileSync(new URL("../src/ui/CodeRun.tsx",import.meta.url),"utf8");assert.match(src,/sandbox="allow-scripts"/);assert.doesNotMatch(src,/allow-same-origin/);assert.match(src,/connect-src 'none'/);assert.match(src,/worker\?\.terminate\(\)/);assert.match(src,/event\.origin!=="null"/);
});
