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
  return {input:"",inputRef:{current:{focus(){}}},onChange(){},onKeyDown(){},onSend(){},onMode(){},onModel(){},onCommands(){},onStorage(){},mode:"Build",model:"",storageReady:true,busy:false,slashMenu:null,...overrides};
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
  assert.match(html,/Build something/);
  assert.match(html,/Debug a problem/);
  assert.match(html,/Learn something/);
  assert.doesNotMatch(html,/term-topbar|AI provider not configured|Add website|YOUR TOOL-POWERED AI WORKSPACE/);
  assert.doesNotMatch(html,/Choose where to save your data/);
  assert.match(renderToStaticMarkup(WelcomeScreen(props({storageReady:false}))),/Choose where to save your data/);
});

test("starter clicks preserve existing draft, focus the input, and never submit",()=>{
  let draft="",focused=false,sent=false;
  const el=WelcomeScreen(props({input:"Existing text",onChange:value=>draft=value,inputRef:{current:{focus:()=>focused=true}},onSend:()=>sent=true}));
  const starters=elements(el).filter(e=>e.props.className==="welcome-starter");
  assert.equal(starters.length,3);
  starters[0].props.onClick();
  assert.match(draft,/^Existing text\n\nHelp me build/);
  assert.equal(focused,true);
  assert.equal(sent,false);
});

test("composer controls invoke the real agent, model, command and send callbacks",()=>{
  const calls=[];
  const el=WelcomeScreen(props({input:"Hello",onMode:()=>calls.push("mode"),onModel:()=>calls.push("model"),onCommands:()=>calls.push("commands"),onSend:()=>calls.push("send")}));
  const all=elements(el);
  for(const label of ["Agent mode: Build","Choose AI model","Open commands"])all.find(e=>e.props["aria-label"]===label).props.onClick();
  all.find(e=>e.type==="form").props.onSubmit({preventDefault(){}});
  assert.deepEqual(calls,["mode","model","commands","send"]);
});
