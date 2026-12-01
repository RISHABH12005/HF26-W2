import test from "node:test";
import assert from "node:assert/strict";
import { DeviceStore, decodeData, pathParts, saveFile, createFolder, listWorkspace, archiveAttachment } from "../src/ui/device-storage.ts";
import { emptyUsage } from "../src/ui/providers.ts";
const notFound=()=>new DOMException("missing","NotFoundError");
class Dir {
  kind="directory"; children=new Map();
  async getDirectoryHandle(name,{create=false}={}) {
    if(!this.children.has(name)){if(!create)throw notFound();this.children.set(name,new Dir());}
    const item=this.children.get(name);if(item.kind!=="directory")throw new DOMException("not directory","TypeMismatchError");return item;
  }
  async getFileHandle(name,{create=false}={}) {
    if(!this.children.has(name)){if(!create)throw notFound();this.children.set(name,new DiskFile());}
    const item=this.children.get(name);if(item.kind!=="file")throw new DOMException("not file","TypeMismatchError");return item;
  }
  async *entries(){yield* this.children.entries();}
  async removeEntry(name,{recursive=false}={}){
    if(!this.children.has(name))throw notFound();
    const item=this.children.get(name);
    if(item.kind==="directory"&&item.children.size&&!recursive)throw Error("not empty");
    this.children.delete(name);
  }
}
class DiskFile {
  kind="file"; value=new Blob([]);
  async getFile(){return this.value;}
  async createWritable(){let value;return {write:async data=>{value=new Blob([data]);},close:async()=>{this.value=value;},abort:async()=>{}};}
}
const data=()=>({version:1,history:[{id:"1",title:"Chat",updatedAt:1,messages:[{role:"user",content:"hello"}]}],usage:emptyUsage(),lastUsages:{},settings:{provider:"ollama",model:"7b",ollamaUrl:"http://127.0.0.1:11434",compatibleUrl:"http://127.0.0.1:1234/v1",mode:"Build"},activeId:"1",sources:[],sessionSources:{}});
test("disk history retains full messages and sources and strips credential fields",()=>{
  const d=data();
  d.history[0].messages=Array.from({length:120},()=>({role:"user",content:"x".repeat(22000)}));
  d.settings.apiKey="secret";d.settings.bridgeToken="secret";d.settings.compatibleUrl="https://user:secret@example.com/v1?key=secret";
  d.sessionSources["1"]=[{id:"x",label:"doc.pdf",text:"Document text",kind:"file",truncated:false}];
  const result=decodeData(d);
  assert.equal(result.history[0].messages.length,120);
  assert.equal(result.history[0].messages[0].content.length,22000);
  assert.equal(result.sessionSources["1"][0].text,"Document text");
  assert.ok(!JSON.stringify(result).includes("secret"));
});
test("save to disk, reopen, and reject a competing writer",async()=>{
  const folder=new Dir(), a=new DeviceStore(folder), b=new DeviceStore(folder);
  assert.equal(await a.load(),null);
  await a.save(data());
  assert.deepEqual(await b.load(),data());
  const changed=data();changed.history[0].title="updated";
  await a.save(changed);
  await assert.rejects(b.save(data()),/changed outside/);
  assert.deepEqual(await new DeviceStore(folder).load(),changed);
});
test("corrupt existing data is not replaced",async()=>{
  const folder=new Dir();const file=await folder.getFileHandle("side-hustle-data.json",{create:true});file.value=new Blob(["not json"]);
  await assert.rejects(new DeviceStore(folder).load());
  assert.equal(await file.value.text(),"not json");
});
test("workspace creates real nested files, preserves existing files, and rejects traversal",async()=>{
  const folder=new Dir();
  await createFolder(folder,"src/components");
  await saveFile(folder,"src/app.ts","hello",true);
  await assert.rejects(saveFile(folder,"src/app.ts","overwrite",true),/already exists/);
  await saveFile(folder,"src/app.ts","updated");
  assert.deepEqual(await listWorkspace(folder),{files:[{path:"src/app.ts",content:"updated"}],folders:["src","src/components"]});
  for(const path of ["../secret","C:/secret","/etc/passwd","a\\b","a//b"])assert.throws(()=>pathParts(path));
  await archiveAttachment(folder,new File(["contents"],"my file.pdf"));
  const attachments=await folder.getDirectoryHandle("attachments");
  assert.equal(attachments.children.size,1);
  assert.equal(await [...attachments.children.values()][0].value.text(),"contents");
});

test("workspace imports binary PDFs/images byte-for-byte without overwriting, and lists previews",async()=>{
  const {importWorkspaceFile,readWorkspaceFile}=await import("../src/ui/device-storage.ts");
  const folder=new Dir();
  const pdf=new File([new Uint8Array([37,80,68,70,0,1,2,3])],"guide.pdf");
  await importWorkspaceFile(folder,"docs/guide.pdf",pdf);
  await importWorkspaceFile(folder,"main.py",new File(["print('hello')"],"main.py"));
  await assert.rejects(importWorkspaceFile(folder,"docs/guide.pdf",new Blob(["bad"])),/already exists/);
  assert.deepEqual(new Uint8Array(await (await readWorkspaceFile(folder,"docs/guide.pdf")).arrayBuffer()),new Uint8Array(await pdf.arrayBuffer()));
  const {files}=await listWorkspace(folder);
  assert.deepEqual(files.find(f=>f.path==="docs/guide.pdf"),{path:"docs/guide.pdf",content:"",kind:"pdf",size:8});
  assert.equal(files.find(f=>f.path==="main.py").content,"print('hello')");
  await assert.rejects(importWorkspaceFile(folder,"../outside.txt",new Blob(["bad"])),/relative workspace path/);
  await assert.rejects(importWorkspaceFile(folder,"huge.pdf",new Blob([new Uint8Array(26*1024*1024)])),/25 MiB/);
});


test("workspace deletion removes only the explicitly selected file or confirmed folder",async()=>{
  const {deleteWorkspaceEntry}=await import("../src/ui/device-storage.ts");
  const folder=new Dir();
  const rootFile=await folder.getFileHandle("side-hustle-data.json",{create:true});
  rootFile.value=new Blob(["keep"]);
  await saveFile(folder,"project/a.txt","a",true);
  await saveFile(folder,"project/b.txt","b",true);
  await saveFile(folder,"other.txt","c",true);
  await deleteWorkspaceEntry(folder,"project/a.txt","file");
  assert.deepEqual((await listWorkspace(folder)).files.map(f=>f.path).sort(),["other.txt","project/b.txt"]);
  await assert.rejects(deleteWorkspaceEntry(folder,"project","file"),/not file/);
  await assert.rejects(deleteWorkspaceEntry(folder,"../side-hustle-data.json","file"),/relative workspace path/);
  await assert.rejects(deleteWorkspaceEntry(folder,"","folder"),/relative workspace path/);
  await deleteWorkspaceEntry(folder,"project","folder");
  assert.deepEqual((await listWorkspace(folder)).files.map(f=>f.path),["other.txt"]);
  assert.equal(await rootFile.value.text(),"keep");
});

test("workspace copy and move preserve binary bytes, nested folders and reject collisions",async()=>{
  const {transferWorkspaceEntry,importWorkspaceFile,readWorkspaceFile}=await import("../src/ui/device-storage.ts");
  const folder=new Dir();
  const original=new Uint8Array([37,80,68,70,0,2,255]);
  await importWorkspaceFile(folder,"src/nested/doc.pdf",new Blob([original]));
  await createFolder(folder,"src/empty");
  await createFolder(folder,"dest");
  await transferWorkspaceEntry(folder,"src","dest/src","folder");
  assert.deepEqual(new Uint8Array(await (await readWorkspaceFile(folder,"dest/src/nested/doc.pdf")).arrayBuffer()),original);
  assert.ok((await listWorkspace(folder)).folders.includes("dest/src/empty"));
  assert.ok((await listWorkspace(folder)).folders.includes("src/empty"));
  await assert.rejects(transferWorkspaceEntry(folder,"src","dest/src","folder",true),/already exists/);
  await assert.rejects(transferWorkspaceEntry(folder,"src","src/nested/src","folder",true),/outside the source/);
  await assert.rejects(transferWorkspaceEntry(folder,"src","../data","folder",true),/relative workspace path/);
  await transferWorkspaceEntry(folder,"src/nested/doc.pdf","dest/document.pdf","file",true);
  assert.deepEqual(new Uint8Array(await (await readWorkspaceFile(folder,"dest/document.pdf")).arrayBuffer()),original);
  assert.ok(!(await listWorkspace(folder)).files.some(f=>f.path==="src/nested/doc.pdf"));
  await transferWorkspaceEntry(folder,"src","renamed","folder",true);
  assert.ok(!(await listWorkspace(folder)).folders.includes("src"));
  assert.ok((await listWorkspace(folder)).folders.includes("renamed/empty"));
});

test("failed destination write leaves original untouched",async()=>{
  const {transferWorkspaceEntry,readWorkspaceFile}=await import("../src/ui/device-storage.ts");
  const folder=new Dir();
  await saveFile(folder,"original.txt","keep this",true);
  const dir=await folder.getDirectoryHandle("workspace");
  const normal=dir.getFileHandle.bind(dir);
  dir.getFileHandle=async(name,options)=>{
    const file=await normal(name,options);
    if(name==="renamed.txt")file.createWritable=async()=>{throw Error("disk full")};
    return file;
  };
  await assert.rejects(transferWorkspaceEntry(folder,"original.txt","renamed.txt","file",true),/original was kept/);
  assert.equal(await (await readWorkspaceFile(folder,"original.txt")).text(),"keep this");
});

test("explicit folder creation rejects duplicate names without changing existing contents",async()=>{
  const folder=new Dir();
  await createFolder(folder,"project",true);
  await saveFile(folder,"project/keep.txt","keep",true);
  await assert.rejects(createFolder(folder,"project",true),/already exists/);
  await assert.rejects(createFolder(folder,"project/keep.txt",true),/already exists/);
  assert.deepEqual(await listWorkspace(folder),{files:[{path:"project/keep.txt",content:"keep"}],folders:["project"]});
  // Imports may still reuse existing directories.
  await createFolder(folder,"project");
  assert.equal((await listWorkspace(folder)).files.length,1);
});

test("autosave checks the previous on-disk value before replacing text",async()=>{
  const folder=new Dir();
  await saveFile(folder,"a.txt","original",true);
  await saveFile(folder,"a.txt","external modification");
  await assert.rejects(saveFile(folder,"a.txt","stale editor content",false,"original"),/changed on disk/);
  assert.equal((await listWorkspace(folder)).files[0].content,"external modification");
  await saveFile(folder,"a.txt","latest editor content",false,"external modification");
  assert.equal((await listWorkspace(folder)).files[0].content,"latest editor content");
});
