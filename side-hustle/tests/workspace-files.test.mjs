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
