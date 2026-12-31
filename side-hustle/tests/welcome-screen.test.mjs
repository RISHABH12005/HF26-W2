import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { transformSync } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";

const require=createRequire(import.meta.url);
const source=readFileSync(new URL("../src/ui/WelcomeScreen.tsx",import.meta.url),"utf8");
const {code}=transformSync(source,{loader:"tsx",jsx:"automatic",format:"cjs"});
const mod={exports:{}};
new Function("require","module","exports",code)(require,mod,mod.exports);
const {WelcomeScreen}=mod.exports;

function props(overrides={}){
  return {input:"",inputRef:{current:{focus(){}}},onChange(){},onKeyDown(){},onSend(){},onSelectModel(){},models:[],onModel(){},onCommands(){},onStorage(){},model:"",storageReady:true,busy:false,slashMenu:null,...overrides};
}
function elements(node){
  if(Array.isArray(node))return node.flatMap(elements);
  if(!node||typeof node!=="object"||!node.props)return [];
  return [node,...elements(node.props.children)];
}

test("redesigned welcome keeps the brand and composer without the old clutter",()=>{
  const html=renderToStaticMarkup(WelcomeScreen(props()));
  assert.match(html,/My <span>AI<\/span>/);
  assert.match(html,/Choose AI model/);
  assert.match(html,/Open commands/);
  assert.doesNotMatch(html,/welcome-mode\b|Agent mode/);
  assert.doesNotMatch(html,/Build something|Debug a problem|Learn something|welcome-starter/);
  assert.doesNotMatch(html,/term-topbar|AI provider not configured|Add website|YOUR TOOL-POWERED AI WORKSPACE/);
  assert.doesNotMatch(html,/Choose where to save your data/);
  assert.match(renderToStaticMarkup(WelcomeScreen(props({storageReady:false}))),/Choose where to save your data/);
});

test("composer preserves its draft while switching model directly",()=>{
  const calls=[];
  const models=[{id:"local:7b",label:"Local 7B"},{id:"local:8b",label:"Local 8B"}];
  const el=WelcomeScreen(props({input:"Existing text",models,model:"local:7b",onSelectModel:value=>calls.push(value),onChange:value=>calls.push("draft:"+value)}));
  const all=elements(el);
  assert.equal(all.find(e=>e.type==="textarea").props.value,"Existing text");
  assert.equal(all.find(e=>e.props["aria-label"]==="Agent mode"),undefined);
  const model=all.find(e=>e.props["aria-label"]==="Select AI model");
  assert.equal(model.props.value,"local:7b");
  model.props.onChange({target:{value:"local:8b"}});
  assert.deepEqual(calls,["local:8b"]);
  const selected=renderToStaticMarkup(WelcomeScreen(props({models,model:"local:8b"})));
  assert.match(selected,/Message My AI/);
  assert.doesNotMatch(selected,/welcome-mode\b|Agent mode/);
  assert.match(selected,/value="local:8b" selected/);
});

test("unconfigured model, commands and send controls invoke the real callbacks",()=>{
  const calls=[];
  const el=WelcomeScreen(props({input:"Hello",onModel:()=>calls.push("model"),onCommands:()=>calls.push("commands"),onSend:()=>calls.push("send")}));
  const all=elements(el);
  for(const label of ["Choose AI model","Open commands"])all.find(e=>e.props["aria-label"]===label).props.onClick();
  all.find(e=>e.type==="form").props.onSubmit({preventDefault(){}});
  assert.deepEqual(calls,["model","commands","send"]);
});

test("busy controls and blank messages cannot be sent, and auto-sizing has a fallback",()=>{
  const busy=elements(WelcomeScreen(props({input:"Hello",busy:true,models:[{id:"local",label:"Local"}],model:"local"})));
  for(const label of ["Select AI model","Send message"])assert.equal(busy.find(e=>e.props["aria-label"]===label).props.disabled,true);
  const blank=elements(WelcomeScreen(props({input:"  "})));
  assert.equal(blank.find(e=>e.props["aria-label"]==="Send message"),undefined);
  assert.equal(blank.find(e=>e.props["aria-label"]==="Dictate"),undefined);
  const css=readFileSync(new URL("../src/ui/styles.css",import.meta.url),"utf8");
  assert.match(css,/welcome-composer textarea \{min-height:76px;max-height:min\(320px,40dvh\);resize:vertical/);
  assert.match(css,/field-sizing:content;resize:none/);
});

test("home layout uses a medium-sized centered composer without scaling the page",()=>{
  const css=readFileSync(new URL("../src/ui/styles.css",import.meta.url),"utf8");
  assert.match(css,/\.welcome-redesigned \{width:min\(calc\(100% - 48px\),660px\)/);
  assert.match(css,/\.welcome-mark \{width:48px;height:48px/);
  assert.match(css,/\.welcome-hero \.term-logo \{font-size:clamp\(32px,5vw,42px\)/);
});

test("new-session toolbar is hidden on desktop but retained for mobile",()=>{
  const css=readFileSync(new URL("../src/ui/styles.css",import.meta.url),"utf8");
  assert.match(css,/@media\(min-width:651px\)\{[^}]*\}[^}]*\.welcome-redesigned \.welcome-controls\{display:none\}/);
  assert.match(css,/\.welcome-redesigned \.welcome-composer textarea\{min-height:96px;padding:15px 16px\}/);
  const html=renderToStaticMarkup(WelcomeScreen(props({models:[{id:"local",label:"Local model"}],model:"local"})));
  assert.match(html,/aria-label="Select AI model"/);
  assert.match(html,/aria-label="Open commands"/);
  assert.doesNotMatch(html,/aria-label="Dictate"/);
});

test("locked data has a clear unlock path on the welcome screen",()=>{
  const html=renderToStaticMarkup(WelcomeScreen(props({storageReady:false,storageLocked:true})));
  assert.match(html,/Your local data is locked/);
  assert.match(html,/Unlock →/);
});

test("dictating does not submit and there is no duplicate microphone",()=>{
  const events=[];const ui=WelcomeScreen(props({input:"नमस्ते",tools:{listening:true},onVoice:()=>events.push("stop"),onSend:()=>events.push("send")}));
  const all=elements(ui);assert.equal(all.find(e=>e.props["aria-label"]==="Stop dictation"),undefined);assert.equal(all.find(e=>e.props["aria-label"]==="Send message"),undefined);all.find(e=>e.type==="form").props.onSubmit({preventDefault(){}});assert.deepEqual(events,[]);
});
