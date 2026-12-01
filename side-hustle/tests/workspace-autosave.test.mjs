import test from "node:test";
import assert from "node:assert/strict";
import {WorkspaceAutosave} from "../src/ui/workspace-autosave.ts";

test("typing bursts coalesce into a single automatic write",async()=>{
  const writes=[];
  let resolve;
  const saved=new Promise(r=>resolve=r);
  const queue=new WorkspaceAutosave((path,content)=>resolve([path,content]),()=>assert.fail("save failed"),10);
  const write=async(...args)=>writes.push(args);
  queue.edit("a.js","a","",write);
  queue.edit("a.js","ab","",write);
  queue.edit("a.js","abc","",write);
  assert.deepEqual(await saved,["a.js","abc"]);
  assert.deepEqual(writes,[["a.js","abc",""]]);
  assert.equal(queue.hasPending,false);
});

test("edits arriving during a write are saved in order, including reverting text",async()=>{
  const writes=[];
  let release,started;
  const wait=new Promise(r=>release=r),ready=new Promise(r=>started=r);
  const queue=new WorkspaceAutosave(()=>{},()=>assert.fail("save failed"));
  const write=async(path,content,expected)=>{writes.push([path,content,expected]);if(content==="new"){started();await wait;}};
  queue.edit("a.txt","new","old",write);
  const saving=queue.flush();
  await ready;
  queue.edit("a.txt","old","old",write);
  queue.edit("b.txt","other","",write);
  release();
  assert.equal(await saving,true);
  assert.deepEqual(writes,[["a.txt","new","old"],["a.txt","old","new"],["b.txt","other",""]]);
  assert.equal(queue.hasPending,false);
  await queue.flush(); // cancel any trailing scheduled timer
});

test("a failed save keeps the draft and allows other files to save and retry",async()=>{
  const failures=[],writes=[];
  const queue=new WorkspaceAutosave(()=>{},(path,error)=>failures.push([path,error.message]));
  let fail=true;
  const write=async(path,content,expected)=>{if(path==="a"&&fail)throw Error("permission lost");writes.push([path,content,expected]);};
  queue.edit("a","new","old",write);
  queue.edit("b","new b","old b",write);
  assert.equal(await queue.flush(),false);
  assert.equal(queue.draft("a"),"new");
  assert.equal(queue.hasPending,true);
  assert.deepEqual(failures,[["a","permission lost"]]);
  assert.deepEqual(writes,[["b","new b","old b"]]);
  fail=false;
  assert.equal(await queue.flush(),true);
  assert.deepEqual(writes,[["b","new b","old b"],["a","new","old"]]);
  assert.equal(queue.hasPending,false);
});

test("committed baseline survives stale UI updates and is cleared after a disk refresh",async()=>{
  const writes=[];
  const queue=new WorkspaceAutosave(()=>{},()=>assert.fail("save failed"));
  const write=async(...args)=>writes.push(args);
  queue.edit("a","one","old",write);await queue.flush();
  queue.edit("a","two","old",write);await queue.flush();
  queue.rebase();
  queue.edit("a","three","changed on disk",write);await queue.flush();
  assert.deepEqual(writes,[["a","one","old"],["a","two","one"],["a","three","changed on disk"]]);
});
