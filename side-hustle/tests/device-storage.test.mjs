import test from "node:test";
import assert from "node:assert/strict";
import { DeviceStore, MissingEncryptedDataError, decodeData, pathParts, saveFile, createFolder, listWorkspace, archiveAttachment } from "../src/ui/device-storage.ts";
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
  const folder=new Dir(), a=new DeviceStore(folder,false), b=new DeviceStore(folder,false);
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

const password="correct horse battery staple";
const dataFile="side-hustle-data.json";
test("encrypt existing JSON in place, preserve data and use fresh IV for every save",async()=>{
  const folder=new Dir(),store=new DeviceStore(folder,false);
  await store.load();await store.save(data());
  await store.enableEncryption(data(),password);
  assert.equal(store.encrypted,true);
  const file=await folder.getFileHandle(dataFile);
  const firstRaw=await file.value.text(),first=JSON.parse(firstRaw);
  assert.equal(first.format,"my-ai-encrypted-v1");
  assert.equal(first.cipher,"AES-256-GCM");
  assert.ok(!firstRaw.includes("hello"));
  assert.ok(!firstRaw.includes(password));
  const updated=data();updated.history[0].title="Private chat";
  await store.save(updated);
  const second=JSON.parse(await file.value.text());
  assert.notEqual(first.iv,second.iv);
  assert.equal(first.salt,second.salt);
  assert.deepEqual(await new DeviceStore(folder).load(password,true),updated);
});
test("locked and incorrect-password stores cannot overwrite encrypted data",async()=>{
  const folder=new Dir(),store=new DeviceStore(folder);
  await store.load();await store.enableEncryption(data(),password);
  const file=await folder.getFileHandle(dataFile),original=await file.value.text();
  await store.lock();assert.equal(store.encrypted,false);
  await assert.rejects(store.save(data()),/Unlock or open/);
  const fresh=new DeviceStore(folder);
  await assert.rejects(fresh.load(),/enter your password/i);
  await assert.rejects(fresh.save(data()),/Unlock or open/);
  await assert.rejects(fresh.load("incorrect password",true),/Incorrect password/);
  assert.equal(await file.value.text(),original);
  assert.deepEqual(await fresh.load(password,true),data());
  const bad=JSON.parse(original);
  const ciphertext=atob(bad.ciphertext);bad.ciphertext=btoa(String.fromCharCode(ciphertext.charCodeAt(0)^1)+ciphertext.slice(1));
  file.value=new Blob([JSON.stringify(bad)]);
  await assert.rejects(new DeviceStore(folder).load(password,true),/damaged encrypted data/);
  assert.equal(await file.value.text(),JSON.stringify(bad));
});
test("failed encryption and missing encrypted data do not overwrite existing storage",async()=>{
  const folder=new Dir(),store=new DeviceStore(folder,false);
  await store.load();await store.save(data());
  const file=await folder.getFileHandle(dataFile),original=await file.value.text();
  await assert.rejects(store.enableEncryption(data(),"short"),/12–1024/);
  assert.equal(store.encrypted,false);assert.equal(await file.value.text(),original);
  const write=file.createWritable;file.createWritable=async()=>{throw Error("disk full");};
  await assert.rejects(store.enableEncryption(data(),password),/disk full/);
  assert.equal(store.encrypted,false);assert.equal(await file.value.text(),original);
  file.createWritable=write;
  await assert.rejects(new DeviceStore(folder).load(password,true),/encrypted file has changed/i);
  await folder.removeEntry(dataFile);
  const missing=new DeviceStore(folder);
  await assert.rejects(missing.load(password,true),/missing/);
  await assert.rejects(missing.save(data()),/Unlock or open/);
});
test("deletion protection persists and blocks operations including stale tabs",async()=>{
  const folder=new Dir(),a=new DeviceStore(folder,false),b=new DeviceStore(folder,false);
  await a.load();await a.save(data());
  await b.load();
  const protectedData={...data(),deletionProtected:true};
  await a.save(protectedData);
  let deleted=false;const destroy=async()=>{deleted=true;};
  await assert.rejects(a.destructive(destroy),/Deletion protection/);
  await assert.rejects(b.destructive(destroy),/changed outside/);
  await a.enableEncryption(protectedData,password);
  const reopened=new DeviceStore(folder);
  assert.equal((await reopened.load(password,true)).deletionProtected,true);
  await assert.rejects(reopened.destructive(destroy),/Deletion protection/);
  assert.equal(deleted,false);
  await reopened.save(data());await reopened.destructive(destroy);
  assert.equal(deleted,true);
});

test("custom provider name and URL survive local storage without saving credentials",async()=>{
  const folder=new Dir(),store=new DeviceStore(folder,false);
  const d=data();d.settings.provider="compatible";d.settings.providerLabel="My provider";d.settings.compatibleUrl="https://example.com/openai/v1";d.settings.apiKey="unsaved key";
  await store.load();await store.save(d);
  const reopened=await new DeviceStore(folder).load();
  assert.equal(reopened.settings.provider,"compatible");
  assert.equal(reopened.settings.providerLabel,"My provider");
  assert.equal(reopened.settings.compatibleUrl,"https://example.com/openai/v1");
  assert.ok(!JSON.stringify(reopened).includes("unsaved key"));
});

test("password is mandatory for all new storage writes and destructive operations",async()=>{
  const folder=new Dir(),store=new DeviceStore(folder);
  await store.load();
  await assert.rejects(store.save(data()),/Set a password/);
  assert.equal(folder.children.has(dataFile),false);
  await assert.rejects(store.destructive(async()=>assert.fail("must remain locked")),/Unlock encrypted data/);
  const protectedData={...data(),deletionProtected:true};
  await store.enableEncryption(protectedData,password);
  const original=await (await folder.getFileHandle(dataFile)).value.text();
  assert.equal(JSON.parse(original).format,"my-ai-encrypted-v1");
  assert.doesNotMatch(original,/hello/);
  assert.deepEqual(await new DeviceStore(folder).load(password,true),protectedData);
});

test("migration keeps old JSON intact until password encryption succeeds, never overwrites changed files",async()=>{
  const folder=new Dir(),legacy=new DeviceStore(folder,false);
  await legacy.load();await legacy.save(data());
  const file=await folder.getFileHandle(dataFile),original=await file.value.text();
  const migrated=new DeviceStore(folder);
  const old=await migrated.load();
  assert.deepEqual(old,data());
  await assert.rejects(migrated.save(old),/Set a password/);
  await assert.rejects(migrated.enableEncryption(old,"short"),/12–1024/);
  assert.equal(await file.value.text(),original);
  const external=data();external.history[0].title="External change";
  await legacy.save(external);
  await assert.rejects(migrated.enableEncryption(old,password),/changed outside/);
  assert.deepEqual(await new DeviceStore(folder).load(),external);
  const fresh=new DeviceStore(folder);
  const latest=await fresh.load();
  await fresh.enableEncryption(latest,password);
  assert.deepEqual(await new DeviceStore(folder).load(password,true),external);
});

test("saved Ollama Cloud custom endpoints migrate to the hosted integration without saving credentials",()=>{
  const d=data();d.settings.provider="compatible";d.settings.providerLabel="ollama.com";d.settings.compatibleUrl="https://ollama.com/v1";d.settings.apiKey="secret";
  const settings=decodeData(d).settings;
  assert.equal(settings.provider,"ollama-cloud");assert.equal(settings.compatibleUrl,"https://ollama.com/api");assert.equal(settings.apiKey,undefined);
  d.settings.compatibleUrl="https://ollama.com.evil.test/v1";
  assert.equal(decodeData(d).settings.provider,"compatible");
});

test("remembered connection survives lock and reload only in the encrypted envelope",async()=>{
  const folder=new Dir(),store=new DeviceStore(folder);
  const d=data(),base=d.settings.compatibleUrl,secret=crypto.randomUUID();
  d.settings.provider="compatible";
  d.settings.providerLabel="Local API";
  d.savedApi={kind:"compatible",label:"Local API",secret,base,model:d.settings.model};
  assert.equal(decodeData(d).savedApi,undefined);
  await store.load();
  await store.enableEncryption(d,password);
  await store.save(d);
  await store.lock();
  const file=await folder.getFileHandle(dataFile);
  const raw=await file.value.text();
  assert.ok(!raw.includes(secret)&&!raw.includes(base));
  const reopened=new DeviceStore(folder);
  await assert.rejects(reopened.load("wrong-password",true));
  assert.equal(await file.value.text(),raw);
  const restored=await reopened.load(password,true);
  assert.equal(restored.savedApi.base,base);
  assert.equal(restored.savedApi.model,d.settings.model);
  assert.ok(restored.savedApi.secret===secret);
  delete restored.savedApi;
  await reopened.save(restored);
  await reopened.lock();
  assert.equal((await new DeviceStore(folder).load(password,true)).savedApi,undefined);
});

test("speech language and explicit consent are authenticated encrypted settings, never default to online",async()=>{
  const d=data();d.settings.voiceLang="en-IN";d.settings.onlineSpeech=true;d.settings.streaming=false;
  const folder=new Dir(),store=new DeviceStore(folder,true);
  await store.load();await store.enableEncryption(d,"Synthetic speech preference password");
  const raw=await (await(await folder.getFileHandle("side-hustle-data.json")).getFile()).text();
  assert.doesNotMatch(raw,/onlineSpeech|en-IN|streaming/);
  const decoded=await(new DeviceStore(folder,true)).load("Synthetic speech preference password",true);
  assert.equal(decoded.settings.onlineSpeech,true);assert.equal(decoded.settings.voiceLang,"en-IN");assert.equal(decoded.settings.streaming,false);
  const invalid=data();invalid.settings.onlineSpeech="yes";invalid.settings.voiceLang="unexpected";invalid.settings.streaming="false";
  assert.equal(decodeData(invalid).settings.onlineSpeech,undefined);
  assert.equal(decodeData(invalid).settings.voiceLang,undefined);assert.equal(decodeData(invalid).settings.streaming,undefined);
});

test("missing encrypted JSON can be recreated only after explicit empty preparation and password; restoration race is preserved",async()=>{
 const folder=new Dir(),password="testing-secret-password-123";const old=new DeviceStore(folder);await old.load();await old.enableEncryption(data(),password);const original=await (await folder.getFileHandle("side-hustle-data.json")).getFile();await folder.removeEntry("side-hustle-data.json");
 await assert.rejects(old.save(data()),MissingEncryptedDataError);const missing=new DeviceStore(folder);await assert.rejects(missing.load(password,true),MissingEncryptedDataError);
 await missing.prepareEmpty();assert.equal(folder.children.has("side-hustle-data.json"),false);const restored=await folder.getFileHandle("side-hustle-data.json",{create:true});restored.value=original;
 await assert.rejects(missing.enableEncryption({...data(),history:[]},password),/changed outside/);assert.equal(await restored.value.text(),await original.text());
 await assert.rejects(new DeviceStore(folder).prepareEmpty(),/now exists/);await folder.removeEntry("side-hustle-data.json");const fresh=new DeviceStore(folder);await fresh.prepareEmpty();const clean={...data(),history:[],activeId:"",sessionSources:{}};await fresh.enableEncryption(clean,password);assert.equal((await new DeviceStore(folder).load(password,true)).history.length,0);
});
