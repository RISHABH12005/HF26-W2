import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {commands,helpSections,slashMatches,isSlashInput,filterCommands,shortcutCommand} from "../src/ui/commands.ts";
import {readHistory,saveSession,searchHistory,recentChatContext} from "../src/ui/history.ts";

test("exactly seven unique commands share menu, slash, and shortcut mappings",()=>{
  assert.deepEqual(commands.map(c=>c.id),["new","model","settings","history","workspace","tools","help"]);
  assert.equal(new Set(commands.map(c=>c.shortcut)).size,7);
  assert.equal(slashMatches("/").length,7);
  assert.deepEqual(slashMatches("/h").map(c=>c.id),["history","help"]);
  assert.equal(slashMatches("/HELP")[0].id,"help");
  assert.equal(filterCommands("Alt+6")[0].id,"tools");
  assert.equal(filterCommands("/workspace")[0].id,"workspace");
  assert.equal(isSlashInput("/usr/bin"),false);
  assert.equal(isSlashInput("explain /help"),false);
  for (const c of commands) assert.equal(shortcutCommand({altKey:true,ctrlKey:false,metaKey:false,shiftKey:false,code:c.code}).id,c.id);
  assert.equal(shortcutCommand({altKey:true,ctrlKey:true,metaKey:false,shiftKey:false,code:"Digit7"}),undefined);
});
test("history retains and updates a session without saving settings or attachment contents",()=>{
  const base={id:"one",title:"First chat",updatedAt:1,messages:[{role:"user",content:"test question"}],apiKey:"must not persist",sourceText:"raw source"};
  let history=saveSession([],base);
  assert.equal(history.length,1);
  assert.equal("apiKey" in history[0],false);
  assert.equal("sourceText" in history[0],false);
  history=saveSession(history,{...base,updatedAt:2,messages:[...base.messages,{role:"assistant",content:"test answer"}]});
  assert.equal(history.length,1);
  assert.equal(history[0].messages.length,2);
  assert.equal(searchHistory(history,"ANSWER").length,1);
  assert.deepEqual(readHistory(JSON.parse(JSON.stringify(history))),history);
});
test("history skips malformed records and bounds saved messages and sessions",()=>{
  const input=Array.from({length:52},(_,i)=>({id:String(i),title:"Chat",updatedAt:i,messages:[{role:"user",content:"hello"}]}));
  assert.equal(readHistory(input).length,40);
  assert.equal(readHistory(input)[0].id,"51");
  assert.deepEqual(readHistory([null,{}, {id:"bad",title:"x",updatedAt:1,messages:[{role:"system",content:"private"}]}]),[]);
  const session={id:"big",title:"Large",updatedAt:100,messages:Array.from({length:101},(_,i)=>({role:"user",content:String(i)}))};
  assert.equal(readHistory([session])[0].messages.length,100);
  assert.equal(readHistory([session])[0].messages[0].content,"1");
});

test("Help reflects current desktop, rename, generation and workspace controls",()=>{
  const rows=helpSections.flatMap(section=>section.rows);
  const keys=action=>rows.find(row=>row.action===action)?.keys;
  assert.equal(keys("Rename conversation"),"Double-click title");
  assert.equal(keys("Rename focused title"),"F2");
  assert.equal(keys("Save new title"),"Enter");
  assert.equal(keys("Complete highlighted slash command"),"Tab");
  assert.equal(keys("Interrupt AI response"),"Esc");
  assert.equal(keys("Stop / unload local Ollama model¹"),"Esc Esc");
  assert.equal(keys("Open context menu"),"Right click / Shift+F10");
  assert.equal(keys("Rename focused file / folder"),"Double click / F2");
  assert.equal(keys("Confirm new file, folder or rename"),"Enter");
  assert.equal(rows.some(row=>/agent|build \/ plan/i.test(row.action)),false);
});

test("desktop question-mark button opens the same Help panel as the slash and keyboard commands",()=>{
  const app=readFileSync(new URL("../src/ui/App.tsx",import.meta.url),"utf8");
  const css=readFileSync(new URL("../src/ui/styles.css",import.meta.url),"utf8");
  assert.match(app,/className="app-help-trigger" onClick=\{\(\)=>runCommand\("help"\)\}/);
  assert.match(app,/aria-label="Help and shortcuts"><CircleHelp/);
  assert.match(app,/case "help": setPalette\("help"\)/);
  assert.match(css,/\.app-help-trigger\{position:fixed;top:14px;right:18px/);
  assert.equal(slashMatches("/help")[0].id,"help");
});

test("failed requests and their prompts are excluded from future model context including old Ollama errors",()=>{
  const valid=[{role:"user",content:"hello"},{role:"assistant",content:"hi"}];
  const messages=[...valid,{role:"user",content:"failed"},{role:"assistant",content:"Ollama Cloud could not complete the chat request. Check model availability and retry."},{role:"user",content:"retry"},{role:"assistant",content:"HTTP 402",failed:true},{role:"user",content:"cancelled"}];
  assert.deepEqual(recentChatContext(messages),valid);
  const history=readHistory([{id:"test",title:"chat",updatedAt:1,messages}]);
  assert.equal(history[0].messages[3].failed,true);assert.equal(history[0].messages[5].failed,true);
});
