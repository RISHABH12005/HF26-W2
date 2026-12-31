import { readSavedApi, type SavedApi } from "./saved-api.ts";
import { cleanProviderLabel, isOllamaCloudEndpoint } from "./custom-provider.ts";
import { createStorageKey, decryptStorage, encryptStorage, encryptedEnvelope, PasswordRequiredError, type StorageKey } from "./storage-crypto.ts";
import { fileKind, MAX_IMPORT_BYTES, MAX_TEXT_BYTES, type WorkspaceFile } from "./workspace-files.ts";
import { isFailedMessage, type ChatSession, type Message } from "./history.ts";
import { type Source } from "./tools.ts";
import { type ProviderName, type UsageLedger, type LastUsage, providerNames, readUsage, readLastUsages } from "./providers.ts";

export type DeviceFolder = FileSystemDirectoryHandle & {
  queryPermission(options: {mode:"readwrite"}): Promise<PermissionState>;
  requestPermission(options: {mode:"readwrite"}): Promise<PermissionState>;
  entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
};
export type SavedSettings = { provider: ProviderName; providerLabel?: string; model: string; ollamaUrl: string; compatibleUrl: string; mode: "Build" | "Plan"; voiceLang?: "auto" | "cloud-auto" | "hi-IN" | "en-IN" | "en-US"; onlineSpeech?:boolean; streaming?:boolean };
export type DeviceData = {
  version: 1; history: ChatSession[]; usage: UsageLedger; lastUsages: Record<string, LastUsage>;
  settings: SavedSettings; activeId: string; sources: Source[];
  sessionSources: Record<string, Source[]>;
  deletionProtected?: boolean;
  savedApi?: SavedApi;
};
const FILE = "side-hustle-data.json";
export class MissingEncryptedDataError extends Error {constructor(){super("Encrypted data file is missing. Restore a backup or explicitly create a new workspace. Nothing was overwritten.");this.name="MissingEncryptedDataError";}}
const OPTIONS = {mode:"readwrite"} as const;
const picker = () => (window as Window & {showDirectoryPicker?: (options: {mode:"readwrite"; id:string})=>Promise<DeviceFolder>}).showDirectoryPicker;
export const supported = () => typeof picker() === "function";
export async function pickFolder() {
  const method = picker();
  if (!method) throw Error("Directory access requires desktop Chrome or Edge. Open this website there.");
  return method.call(window, {...OPTIONS,id:"side-hustle-data"});
}
function database(): Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{
    const request = indexedDB.open("side-hustle-device",1);
    request.onupgradeneeded = () => request.result.createObjectStore("location");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function rememberedLocation(): Promise<{folder:DeviceFolder;encrypted:boolean}|undefined> {
  const db = await database();
  try { return await new Promise((resolve,reject)=>{
    const tx=db.transaction("location"), object=tx.objectStore("location");
    const folder=object.get("folder"), encrypted=object.get("encrypted");
    tx.oncomplete=()=>resolve(folder.result?{folder:folder.result,encrypted:encrypted.result===true}:undefined);
    tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
  }); } finally { db.close(); }
}
export async function rememberFolder(folder: DeviceFolder,encrypted:boolean) {
  const db = await database();
  try { await new Promise<void>((resolve,reject)=>{
    const tx = db.transaction("location","readwrite");
    tx.objectStore("location").put(folder,"folder");
    tx.objectStore("location").put(encrypted,"encrypted");
    tx.oncomplete=()=>resolve(); tx.onerror=()=>reject(tx.error); tx.onabort=()=>reject(tx.error);
  }); } finally {db.close();}
}
export const permitted = (folder: DeviceFolder) => folder.queryPermission(OPTIONS);
export const requestAccess = (folder: DeviceFolder) => folder.requestPermission(OPTIONS);
const string = (v:unknown, fallback="") => typeof v==="string" ? v : fallback;
function safeUrl(value:unknown, fallback:string) {
  try { const u = new URL(string(value)); return ["http:","https:"].includes(u.protocol) && !u.username && !u.password && !u.search && !u.hash ? u.href : fallback; } catch { return fallback; }
}
function sources(value:unknown): Source[] {
  return Array.isArray(value) ? value.filter(s=>s && typeof s.id==="string" && typeof s.label==="string" && typeof s.text==="string" && ["file","website","github"].includes(s.kind)).map(s=>({id:s.id,label:s.label,text:s.text,kind:s.kind,truncated:s.truncated===true})) : [];
}
export function decodeData(value:unknown): DeviceData {
  if (!value || typeof value!=="object") throw Error("Invalid local data file.");
  const d = value as DeviceData;
  if (d.version!==1 || !Array.isArray(d.history) || !d.settings || typeof d.settings!=="object") throw Error("Unrecognized local data file. It has not been overwritten.");
  const history:ChatSession[] = d.history.map(s=>{
    if (!s || typeof s.id!=="string" || typeof s.title!=="string" || !Number.isFinite(s.updatedAt) || !Array.isArray(s.messages)) throw Error("Invalid saved chat. The data file has not been overwritten.");
    const messages:Message[] = s.messages.map(m=>{
      if (!m || !["user","assistant"].includes(m.role) || typeof m.content!=="string") throw Error("Invalid saved message.");
      return {role:m.role,content:m.content,...(isFailedMessage(m)?{failed:true}:{}),...(typeof m.model==="string"?{model:m.model}:{}),...(Array.isArray(m.sources)?{sources:m.sources.filter(x=>typeof x==="string")}: {})};
    });
    return {id:s.id,title:s.title,updatedAt:s.updatedAt,messages};
  });
  const ollamaCloud=d.settings.provider==="compatible"&&typeof d.settings.compatibleUrl==="string"&&isOllamaCloudEndpoint(d.settings.compatibleUrl);
  const settings:SavedSettings = {
    provider:ollamaCloud?"ollama-cloud":Object.hasOwn(providerNames,d.settings.provider)?d.settings.provider:"ollama",
    ...(!ollamaCloud&&d.settings.provider==="compatible"&&cleanProviderLabel(d.settings.providerLabel)?{providerLabel:cleanProviderLabel(d.settings.providerLabel)}:{}),
    ...(d.settings.onlineSpeech===true?{onlineSpeech:true}:{}),...(d.settings.streaming===false?{streaming:false}:{}),...(["auto","cloud-auto","hi-IN","en-IN","en-US"].includes(d.settings.voiceLang||"")?{voiceLang:d.settings.voiceLang}:{}),
    model:string(d.settings.model),mode:d.settings.mode==="Plan"?"Plan":"Build",
    ollamaUrl:safeUrl(d.settings.ollamaUrl,"http://127.0.0.1:11434").replace(/\/$/,""),
    compatibleUrl:ollamaCloud?"https://ollama.com/api":d.settings.compatibleUrl===""?"":safeUrl(d.settings.compatibleUrl,"http://127.0.0.1:1234/v1"),
  };
  return {version:1,...(d.deletionProtected===true?{deletionProtected:true}:{}),history,usage:readUsage(d.usage),lastUsages:readLastUsages(d.lastUsages),settings,
    activeId:string(d.activeId),sources:sources(d.sources),
    sessionSources:Object.fromEntries(Object.entries(d.sessionSources || {}).filter(([id])=>history.some(s=>s.id===id)).map(([id,v])=>[id,sources(v)]))};
}
async function readRaw(folder:DeviceFolder) {
  try { return await (await (await folder.getFileHandle(FILE)).getFile()).text(); }
  catch(e) { if(e instanceof Error && e.name==="NotFoundError") return null; throw e; }
}
async function write(file:FileSystemFileHandle, data:string|Blob) {
  const stream=await file.createWritable();
  try {await stream.write(data);await stream.close();} catch(e){await stream.abort().catch(()=>{});throw e;}
}
// Serial writes and optimistic conflict detection avoid silently overwriting changes in another tab.
export class DeviceStore {
  private previous:string|null=null;
  private loaded=false;
  private deletionProtected=false;
  private storageKey:StorageKey|null=null;
  private queue:Promise<unknown>=Promise.resolve();
  readonly folder:DeviceFolder;
  private readonly requireEncryption:boolean;
  constructor(folder:DeviceFolder,requireEncryption=true) {this.folder=folder;this.requireEncryption=requireEncryption;}
  get encrypted(){return this.storageKey!==null;}
  async load(password?:string,requireEncrypted=false) {
    this.loaded=false;this.storageKey=null;
    const raw=await readRaw(this.folder);
    let data:DeviceData|null=null;
    if(raw!==null){
      const parsed=JSON.parse(raw);
      if(encryptedEnvelope(parsed)){
        if(password===undefined)throw new PasswordRequiredError();
        const unlocked=await decryptStorage(parsed,password);
        const decrypted=JSON.parse(unlocked.text);
        data=decodeData(decrypted);
        const saved=readSavedApi(decrypted.savedApi);
        if(saved)data.savedApi=saved;
        this.storageKey=unlocked.storage;
      }else{
        if(requireEncrypted)throw Error("The encrypted file has changed. Nothing was overwritten.");
        data=decodeData(parsed);
      }
    }else if(requireEncrypted)throw new MissingEncryptedDataError();
    this.previous=raw;this.loaded=true;this.deletionProtected=data?.deletionProtected===true;
    return data;
  }
  /** Deliberately start fresh only after confirming no JSON exists. The
   * normal optimistic check also rejects a file restored during password setup. */
  async prepareEmpty(){
    this.loaded=false;this.storageKey=null;
    if(await readRaw(this.folder)!==null)throw Error("A data file now exists. Open or unlock it instead; nothing was overwritten.");
    this.previous=null;this.loaded=true;this.deletionProtected=true;
  }
  private enqueue(task:()=>Promise<void>){
    const next=this.queue.then(()=>navigator.locks ? navigator.locks.request("side-hustle-write",task) : task());
    this.queue=next.catch(()=>{});
    return next;
  }
  private async check(){
    if(!this.loaded)throw Error("Unlock or open the data file before saving.");
    const actual=await readRaw(this.folder);
    if(actual===null&&this.previous!==null&&this.requireEncryption)throw new MissingEncryptedDataError();
    if(actual!==this.previous)throw Error("The local data file changed outside this tab. Reopen the folder before saving again.");
  }
  private async commit(serialized:string){
    await write(await this.folder.getFileHandle(FILE,{create:true}),serialized);
    this.previous=serialized;
  }
  save(data:DeviceData) {
    const safe=decodeData(data);
    const saved=this.storageKey && readSavedApi(data.savedApi);
    if(saved)safe.savedApi=saved;
    const plain=JSON.stringify(safe,null,2);
    return this.enqueue(async()=>{
      await this.check();
      if((this.requireEncryption||saved)&&!this.storageKey)throw Error("Set a password before saving local data.");
      const serialized=this.storageKey?await encryptStorage(plain,this.storageKey):plain;
      await this.check();
      if(this.previous!==serialized)await this.commit(serialized);
      this.deletionProtected=safe.deletionProtected===true;
    });
  }
  enableEncryption(data:DeviceData,password:string) {
    const safe=decodeData(data);
    const plain=JSON.stringify(safe,null,2);
    return this.enqueue(async()=>{
      await this.check();
      if(this.storageKey)throw Error("Encryption is already enabled.");
      const key=await createStorageKey(password);
      const encrypted=await encryptStorage(plain,key);
      await this.check();
      await this.commit(encrypted);
      this.storageKey=key;this.deletionProtected=safe.deletionProtected===true;
    });
  }
  // Serialize destructive workspace operations with storage writes. A stale
  // tab cannot delete after another tab has changed the protection setting.
  destructive(task:()=>Promise<void>){
    return this.enqueue(async()=>{
      await this.check();
      if(this.requireEncryption&&!this.storageKey)throw Error("Unlock encrypted data before changing the workspace.");
      if(this.deletionProtected)throw Error("Deletion protection is enabled in Storage.");
      await task();
    });
  }
  async flush(){await this.queue;}
  async lock(){await this.flush();this.storageKey=null;this.previous=null;this.loaded=false;}
}
export function pathParts(path:string) {
  const parts=path.split("/");
  if (path.length>240 || parts.some(p=>!p || p==="." || p===".." || /[\\:\u0000-\u001f<>"|?*]/.test(p) || /[. ]$/.test(p))) throw Error("Use a valid relative workspace path.");
  return parts;
}
async function workspace(folder:DeviceFolder){return await folder.getDirectoryHandle("workspace",{create:true}) as DeviceFolder;}
async function parent(folder:DeviceFolder,path:string,create:boolean) {
  const parts=pathParts(path), name=parts.pop()!;
  let dir=await workspace(folder);
  for(const part of parts) dir=await dir.getDirectoryHandle(part,{create}) as DeviceFolder;
  return {dir,name};
}
export async function listWorkspace(folder:DeviceFolder) {
  const files:WorkspaceFile[]=[]; const folders:string[]=[];
  async function walk(dir:DeviceFolder,prefix:string,depth:number) {
    if(depth>20) return;
    for await(const [name,item] of dir.entries()) {
      const path=prefix+name;
      if(item.kind==="directory"){folders.push(path);await walk(item as DeviceFolder,path+"/",depth+1);}
      else {
        const f=await (item as FileSystemFileHandle).getFile();
        const kind=fileKind(path,f.size,new Uint8Array(await f.slice(0,4096).arrayBuffer()));
        files.push(kind?{path,content:"",kind,size:f.size}:{path,content:await f.text()});
      }
    }
  }
  await walk(await workspace(folder),"",0);
  return {files,folders};
}
export async function saveFile(folder:DeviceFolder,path:string,content:string,create=false,expected?:string) {
  if(new Blob([content]).size>MAX_TEXT_BYTES) throw Error("Text files must be at most 500 KB.");
  const {dir,name}=await parent(folder,path,create);
  if(create) {
    try {await dir.getFileHandle(name);throw Error("A file already exists at that path.");}
    catch(e){if(!(e instanceof Error) || e.name!=="NotFoundError") throw e;}
  }
  const handle=await dir.getFileHandle(name,{create});
  if(expected!==undefined && await (await handle.getFile()).text()!==expected)throw Error("The file changed on disk. Your unsaved edit is kept in the editor.");
  await write(handle,content);
}
export async function readWorkspaceFile(folder:DeviceFolder,path:string) {
  const {dir,name}=await parent(folder,path,false);
  return (await dir.getFileHandle(name)).getFile();
}
export async function importWorkspaceFile(folder:DeviceFolder,path:string,file:Blob) {
  if(file.size>MAX_IMPORT_BYTES) throw Error("Files must be at most 25 MiB.");
  const {dir,name}=await parent(folder,path,true);
  try {await dir.getFileHandle(name);throw Error("A file already exists at that path.");}
  catch(e){if(!(e instanceof Error) || e.name!=="NotFoundError") throw e;}
  await write(await dir.getFileHandle(name,{create:true}),file);
}
export async function createFolder(folder:DeviceFolder,path:string,exclusive=false) {
  const {dir,name}=await parent(folder,path,true);
  if(exclusive)await requireMissing(dir,name);
  await dir.getDirectoryHandle(name,{create:true});
}
export async function archiveAttachment(folder:DeviceFolder,file:File) {
  const dir=await folder.getDirectoryHandle("attachments",{create:true});
  const name=crypto.randomUUID()+"-"+file.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-150);
  await write(await dir.getFileHandle(name,{create:true}),file);
}

// Called after the user chooses Delete. Never permit deleting the workspace root.
export async function deleteWorkspaceEntry(folder:DeviceFolder,path:string,kind:"file"|"folder") {
  const {dir,name}=await parent(folder,path,false);
  if(kind==="folder") await dir.getDirectoryHandle(name);
  else await dir.getFileHandle(name);
  await dir.removeEntry(name,{recursive:kind==="folder"});
}

type CopyNode={name:string;kind:"file";file:File}|{name:string;kind:"folder";children:CopyNode[]};
async function snapshotEntry(dir:DeviceFolder,name:string,kind:"file"|"folder",depth=0):Promise<CopyNode> {
  if(depth>20)throw Error("Folder nesting is too deep to transfer safely.");
  if(kind==="file")return {name,kind,file:await (await dir.getFileHandle(name)).getFile()};
  const source=await dir.getDirectoryHandle(name) as DeviceFolder;
  const children:CopyNode[]=[];
  for await(const [child,handle] of source.entries())children.push(await snapshotEntry(source,child,handle.kind==="directory"?"folder":"file",depth+1));
  children.sort((a,b)=>a.name.localeCompare(b.name));
  return {name,kind,children};
}
function sameSnapshot(a:CopyNode,b:CopyNode):boolean {
  if(a.kind!==b.kind||a.name!==b.name)return false;
  if(a.kind==="file"&&b.kind==="file")return a.file.size===b.file.size&&a.file.lastModified===b.file.lastModified;
  return a.kind==="folder"&&b.kind==="folder"&&a.children.length===b.children.length&&a.children.every((child,i)=>sameSnapshot(child,b.children[i]));
}
async function requireMissing(dir:DeviceFolder,name:string) {
  try {await dir.getFileHandle(name);}
  catch(e) {if(e instanceof Error&&e.name==="NotFoundError")return; if(e instanceof Error&&e.name==="TypeMismatchError")throw Error("A folder already exists at that destination.");throw e;}
  throw Error("A file already exists at that destination.");
}
async function copySnapshot(dir:DeviceFolder,node:CopyNode,name:string) {
  await requireMissing(dir,name);
  if(node.kind==="file"){
    const file=await dir.getFileHandle(name,{create:true});
    await write(file,node.file);
    if((await file.getFile()).size!==node.file.size)throw Error("Copied file size does not match the original.");
  }else{
    const dest=await dir.getDirectoryHandle(name,{create:true}) as DeviceFolder;
    for(const child of node.children)await copySnapshot(dest,child,child.name);
  }
}
// Browsers lack a portable native rename/move for selected folders. Copy first,
// then remove the source only after the entire copy succeeds and remains unchanged.
export async function transferWorkspaceEntry(folder:DeviceFolder,source:string,destination:string,kind:"file"|"folder",move=false) {
  const from=pathParts(source).join("/"),to=pathParts(destination).join("/");
  if(from.toLowerCase()===to.toLowerCase()||to.toLowerCase().startsWith(from.toLowerCase()+"/"))throw Error("Choose a different destination outside the source folder.");
  const src=await parent(folder,from,false),dst=await parent(folder,to,false);
  await requireMissing(dst.dir,dst.name);
  const snapshot=await snapshotEntry(src.dir,src.name,kind);
  try {await copySnapshot(dst.dir,snapshot,dst.name);}
  catch(e){throw Error("Copy incomplete; the original was kept. "+(e instanceof Error?e.message:"Transfer failed."));}
  if(move){
    if(!sameSnapshot(snapshot,await snapshotEntry(src.dir,src.name,kind)))throw Error("The source changed while copying. Both copies were kept.");
    try {await src.dir.removeEntry(src.name,{recursive:kind==="folder"});}
    catch(e){throw Error("Copied successfully, but the original could not be removed. Both copies were kept. "+(e instanceof Error?e.message:""));}
  }
}
