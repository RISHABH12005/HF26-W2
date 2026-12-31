import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { transformSync } from "esbuild";
import { createElement } from "react";
import {modelBilling} from "../src/ui/providers.ts";
import { renderToStaticMarkup } from "react-dom/server";

const require=createRequire(import.meta.url);
const source=readFileSync(new URL("../src/ui/SettingsControls.tsx",import.meta.url),"utf8");
const {code}=transformSync(source,{loader:"tsx",jsx:"automatic",format:"cjs"});
const mod={exports:{}};
new Function("require","module","exports",code)(name=>name==="./providers"?{modelBilling,displayModelName:label=>label.replace(/\s*\(free\)\s*$/i, "").trim()||label}:require(name),mod,mod.exports);
const {SettingsHeader,SettingsTabs,ProviderModeCards,SettingsModelPicker,matchingModels,modelListBilling}=mod.exports;
function all(node){
  if(Array.isArray(node))return node.flatMap(all);
  if(!node||typeof node!=="object"||!node.props)return [];
  return [node,...all(node.props.children)];
}
test("settings header uses real close callback and accessible title",()=>{
  let closed=false;
  const header=SettingsHeader({onClose:()=>closed=true});
  const html=renderToStaticMarkup(header);
  assert.match(html,/Close settings/);
  assert.match(html,/Settings/);
  all(header).find(x=>x.type==="button").props.onClick();
  assert.equal(closed,true);
});
test("settings navigation preserves real tab callbacks and supports keyboard navigation",()=>{
  const calls=[];
  const nav=SettingsTabs({active:"connection",tokenCount:8078,onChange:value=>calls.push(value)});
  const buttons=all(nav).filter(x=>x.type==="button");
  assert.equal(buttons.length,3);
  assert.deepEqual(buttons.map(x=>x.props["aria-selected"]),[true,false,false]);
  assert.deepEqual(buttons.map(x=>x.props.tabIndex),[0,-1,-1]);
  buttons[1].props.onClick();
  let focus=false;
  buttons[0].props.onKeyDown({key:"ArrowRight",preventDefault(){},currentTarget:{parentElement:{querySelectorAll:()=>[{},{focus(){focus=true;}},{}]}}});
  assert.deepEqual(calls,["storage","storage"]);
  assert.equal(focus,true);
  assert.match(renderToStaticMarkup(nav),/8,078/);
});
test("provider mode cards reflect connection mode and disable changes during busy requests",()=>{
  const calls=[];
  const cards=ProviderModeCards({local:true,busy:false,onLocal:()=>calls.push("local"),onCloud:()=>calls.push("cloud")});
  const buttons=all(cards).filter(x=>x.type==="button");
  assert.deepEqual(buttons.map(b=>b.props["aria-pressed"]),[true,false]);
  buttons.forEach(b=>b.props.onClick());
  assert.deepEqual(calls,["local","cloud"]);
  const busy=all(ProviderModeCards({local:false,busy:true,onLocal(){},onCloud(){}})).filter(x=>x.type==="button");
  assert.ok(busy.every(b=>b.props.disabled));
});
test("search only filters discovered models and preserves an unmatched selection",()=>{
  const models=[{id:"qwen2.5:7b",label:"Qwen"},{id:"deepseek-r1:7b",label:"DeepSeek"}];
  assert.deepEqual(matchingModels(models,"DEEP",models[0].id),{matches:[models[1]],options:models});
  assert.deepEqual(matchingModels(models,"nothing",models[1].id),{matches:[],options:[models[1]]});
  assert.deepEqual(matchingModels(models,"",models[0].id).options,models);
  const html=renderToStaticMarkup(createElement(SettingsModelPicker,{models:Array.from({length:9},(_,i)=>({id:String(i),label:"Model "+i})),model:"0",busy:false,onChange(){}}));
  assert.match(html,/role="combobox"/);
  assert.match(html,/Choose or search model/);
  assert.match(html,/value="Model 0"/);
  assert.equal((html.match(/role="combobox"/g)||[]).length,1);
  assert.doesNotMatch(html,/<select|Search detected models/);
});
test("settings usage visualization is based on real counts and navigation stays outside scroll pane",()=>{
  const app=readFileSync(new URL("../src/ui/App.tsx",import.meta.url),"utf8");
  assert.match(app,/<SettingsTabs active=\{settingsTab\} tokenCount=\{tokenCount\} onChange=\{tab=>\{if\(!storageBusy\)setSettingsTab\(tab\);\}\}\/>\s*<div className="term-settings compact-settings"/);
  assert.match(app,/100\*totals.inputTokens\/tokenCount/);
  assert.match(app,/100\*totals.outputTokens\/tokenCount/);
  assert.match(app,/Not reported/);
  assert.match(app,/totals.unknownRequests===totals.requests\?"Unknown"/);
});

test("usage settings rely on the tabs rather than a redundant back button",()=>{
  const app=readFileSync(new URL("../src/ui/App.tsx",import.meta.url),"utf8");
  assert.doesNotMatch(app,/Back to connection/);
  const nav=SettingsTabs({active:"usage",tokenCount:0,onChange(){}});
  const buttons=all(nav).filter(x=>x.type==="button");
  assert.equal(buttons.length,3);
  assert.deepEqual(buttons.map(x=>x.props["aria-selected"]),[false,false,true]);
});

test("shortcut footer is removed from all palettes; shortcuts still appear in Help",()=>{
  const app=readFileSync(new URL("../src/ui/App.tsx",import.meta.url),"utf8");
  assert.doesNotMatch(app,/term-palette-bottom/);
  assert.match(app,/helpSections.map/);
});
test("storage UI shows deletion protection, password encryption, and locked state",()=>{
  const src=readFileSync(new URL("../src/ui/StorageSettings.tsx",import.meta.url),"utf8");
  const out=transformSync(src,{loader:"tsx",jsx:"automatic",format:"cjs"});
  const module={exports:{}};
  new Function("require","module","exports",out.code)(name=>name==="./SettingsControls"?mod.exports:require(name),module,module.exports);
  const {StorageSettings}=module.exports;
  const props={folderName:"Code",ready:true,busy:false,opening:false,saveFailed:false,status:"Saved to device",supported:true,error:"",encrypted:false,protectedFromDeletion:true};
  const normal=renderToStaticMarkup(createElement(StorageSettings,{...props,folderName:undefined,setupName:"Code",migrating:true,ready:false}));
  assert.match(normal,/Encrypt existing data/);
  assert.match(normal,/Confirm password/);
  assert.doesNotMatch(normal,/role="switch"/);
  assert.match(normal,/Windows File Explorer/);
  const encrypted=renderToStaticMarkup(createElement(StorageSettings,{...props,encrypted:true}));
  assert.match(encrypted,/role="switch" aria-checked="true"/);
  assert.match(encrypted,/Lock now/);
  assert.match(encrypted,/AES-256-GCM/);
  const locked=renderToStaticMarkup(createElement(StorageSettings,{...props,folderName:undefined,lockedName:"Code",ready:false}));
  assert.match(locked,/Unlock Code/);
  assert.match(locked,/type="password"/);
  assert.doesNotMatch(locked,/role="switch"/);
  assert.match(locked,/storage-layout has-security/);
  assert.match(locked,/storage-folder-column[\s\S]*Choose storage folder[\s\S]*Physical folder protection[\s\S]*storage-security-column[\s\S]*Unlock Code/);
  assert.match(encrypted,/storage-folder-column[\s\S]*Physical folder protection[\s\S]*storage-security-column[\s\S]*JSON encryption[\s\S]*Deletion protection/);
  assert.match(normal,/storage-security-column[\s\S]*Encrypt existing data/);

});

test("app never activates an unencrypted folder or autosaves before password setup",()=>{
  const app=readFileSync(new URL("../src/ui/App.tsx",import.meta.url),"utf8");
  assert.match(app,/const storageReady = !!store && encryptedStorage/);
  assert.match(app,/if\(!target.encrypted\)throw Error/);
  assert.match(app,/await setup.target.enableEncryption\(setup.data,password\)/);
  assert.match(app,/encryptionSetup.current=\{target,data,migrateLegacy/);
  assert.doesNotMatch(app,/if \(!existing\) await target.save/);
  assert.match(app,/target.load\(password,password!==undefined\|\|expectedEncrypted\)/);
});

test("saved API card exposes only explicit replacement and deletion, not credentials",()=>{
 const calls=[];const card=mod.exports.SavedConnectionCard({label:"Example provider",model:"example-model",busy:false,connected:true,onReplace:()=>calls.push("replace"),onDelete:()=>calls.push("delete")});
 const buttons=all(card).filter(x=>x.type==="button");assert.equal(buttons.length,2);buttons.forEach(x=>x.props.onClick());assert.deepEqual(calls,["replace","delete"]);
 const html=renderToStaticMarkup(card);assert.match(html,/Example provider/);assert.match(html,/Connected · encrypted/);assert.doesNotMatch(html,/password|Restore|Remember API/);
 assert.ok(all(mod.exports.SavedConnectionCard({label:"Test",model:"m",busy:true,connected:false,onReplace(){},onDelete(){}})).filter(x=>x.type==="button").every(x=>x.props.disabled));
});

test("model chooser distinguishes reported free, paid, local and unknown pricing",()=>{
 const models=[{id:"free",label:"Free model",billing:"free"},{id:"charge",label:"Premium",price:{inputPerMillion:1,outputPerMillion:2}},{id:"zero",label:"Zero",price:{inputPerMillion:0,outputPerMillion:0}},{id:"local",label:"Installed",billing:"local"},{id:"unknown",label:"Unreported"}];
 assert.deepEqual(models.map(m=>modelListBilling(m).label),["Free","Paid","Zero rate","Local","Unknown"]);
 assert.deepEqual(matchingModels(models,"paid","").matches.map(m=>m.id),["charge"]);
});
