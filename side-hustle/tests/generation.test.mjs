import test from "node:test";
import assert from "node:assert/strict";
import {GenerationControl,DOUBLE_ESCAPE_MS} from "../src/ui/generation.ts";
test("single Escape aborts once and quick second Escape stops even after request settles",()=>{
  const control=new GenerationControl();
  const unload=async()=>{};
  const request=control.start(unload);
  assert.equal(control.press(100).kind,"interrupt");
  assert.equal(request.controller.signal.aborted,true);
  control.finish(request);
  const stop=control.press(100+DOUBLE_ESCAPE_MS);
  assert.equal(stop.kind,"stop");
  assert.equal(stop.request.unload,unload);
  assert.equal(control.press(100+DOUBLE_ESCAPE_MS+1),null);
});
test("expired second Escape is ignored and a fresh request clears the previous stop target",()=>{
  const control=new GenerationControl();
  const request=control.start();
  control.press(100);control.finish(request);
  assert.equal(control.press(100+DOUBLE_ESCAPE_MS+1),null);
  const next=control.start();
  assert.equal(control.press(100+DOUBLE_ESCAPE_MS+2).request,next);
  assert.equal(next.controller.signal.aborted,true);
});
test("Escape after normal completion does not stop an idle model",()=>{
  const control=new GenerationControl();
  const request=control.start(async()=>{});
  control.finish(request);
  assert.equal(control.press(100),null);
});
