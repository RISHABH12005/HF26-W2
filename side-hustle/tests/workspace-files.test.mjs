import test from "node:test";
import assert from "node:assert/strict";
import {fileKind,fileLabel,isMarkdown} from "../src/ui/workspace-files.ts";
test("workspace supports Markdown, PDF, images, code and non-editable binary files",()=>{
 assert.equal(isMarkdown("docs/README.MD"),true);
 assert.equal(isMarkdown("src/main.py"),false);
 assert.equal(fileLabel("main.py"),"Python");
 assert.equal(fileLabel("site.tsx"),"TypeScript JSX");
 assert.equal(fileKind("large.pdf",1000000),"pdf");
 assert.equal(fileKind("photo.png",1000000),"image");
 assert.equal(fileKind("executable.exe",3),"binary");
 assert.equal(fileKind("unknown.dat",10,new Uint8Array([0,1])),"binary");
 assert.equal(fileKind("app.js",8),undefined);
});

test("copy paths preserve extensions and avoid case-insensitive collisions",async()=>{
  const {copyDestination}=await import("../src/ui/workspace-files.ts");
  assert.equal(copyDestination("src","src/hello.py",["src/hello.py","src/HELLO COPY.py"],false),"src/hello copy 2.py");
  assert.equal(copyDestination("","src",["src"],true),"src copy");
  assert.equal(copyDestination("other","src/hello.py",[],false),"other/hello.py");
});
