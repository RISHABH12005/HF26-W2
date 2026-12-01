import { fileKind, MAX_IMPORT_BYTES, MAX_TEXT_BYTES, type WorkspaceFile } from "./workspace-files.ts";
import { type ChatSession, type Message } from "./history.ts";
import { type Source } from "./tools.ts";
import { type ProviderName, type UsageLedger, type LastUsage, providerNames, readUsage, readLastUsages } from "./providers.ts";

export type DeviceFolder = FileSystemDirectoryHandle & {
  queryPermission(options: {mode:"readwrite"}): Promise<PermissionState>;
  requestPermission(options: {mode:"readwrite"}): Promise<PermissionState>;
  entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
};
export type SavedSettings = { provider: ProviderName; model: string; ollamaUrl: string; compatibleUrl: string; mode: "Build" | "Plan" };
export type DeviceData = {
  version: 1; history: ChatSession[]; usage: UsageLedger; lastUsages: Record<string, LastUsage>;
  settings: SavedSettings; activeId: string; sources: Source[];
  sessionSources: Record<string, Source[]>;
};
const FILE = "side-hustle-data.json";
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
export async function rememberedFolder(): Promise<DeviceFolder | undefined> {
  const db = await database();
  try { return await new Promise((resolve,reject)=>{
    const req = db.transaction("location").objectStore("location").get("folder");
    req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
  }); } finally { db.close(); }
}
export async function rememberFolder(folder: DeviceFolder) {
  const db = await database();
  try { await new Promise<void>((resolve,reject)=>{
    const tx = db.transaction("location","readwrite");
    tx.objectStore("location").put(folder,"folder");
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
      return {role:m.role,content:m.content,...(typeof m.model==="string"?{model:m.model}:{}),...(Array.isArray(m.sources)?{sources:m.sources.filter(x=>typeof x==="string")}: {})};
    });
    return {id:s.id,title:s.title,updatedAt:s.updatedAt,messages};
  });
  const settings:SavedSettings = {
    provider:Object.hasOwn(providerNames,d.settings.provider)?d.settings.provider:"ollama",
    model:string(d.settings.model),mode:d.settings.mode==="Plan"?"Plan":"Build",
    ollamaUrl:safeUrl(d.settings.ollamaUrl,"http://127.0.0.1:11434").replace(/\/$/,""),
    compatibleUrl:safeUrl(d.settings.compatibleUrl,"http://127.0.0.1:1234/v1"),
  };
  return {version:1,history,usage:readUsage(d.usage),lastUsages:readLastUsages(d.lastUsages),settings,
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
  private queue:Promise<unknown>=Promise.resolve();
  readonly folder:DeviceFolder;
  constructor(folder:DeviceFolder) {this.folder=folder;}
  async load() {
    this.previous=await readRaw(this.folder);
    return this.previous===null ? null : decodeData(JSON.parse(this.previous));
  }
  save(data:DeviceData) {
    const serialized=JSON.stringify(data,null,2);
    const task=async()=>{
      if (await readRaw(this.folder)!==this.previous) throw Error("The local data file changed outside this tab. Reopen the folder before saving again.");
      if(this.previous===serialized) return;
      await write(await this.folder.getFileHandle(FILE,{create:true}),serialized);
      this.previous=serialized;
    };
    const next=this.queue.then(()=>navigator.locks ? navigator.locks.request("side-hustle-write",task) : task());
    this.queue=next.catch(()=>{});
    return next;
  }
  async flush(){await this.queue;}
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
export async function saveFile(folder:DeviceFolder,path:string,content:string,create=false) {
  if(new Blob([content]).size>MAX_TEXT_BYTES) throw Error("Text files must be at most 500 KB.");
  const {dir,name}=await parent(folder,path,create);
  if(create) {
    try {await dir.getFileHandle(name);throw Error("A file already exists at that path.");}
    catch(e){if(!(e instanceof Error) || e.name!=="NotFoundError") throw e;}
  }
  await write(await dir.getFileHandle(name,{create}),content);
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
export async function createFolder(folder:DeviceFolder,path:string) {
  const {dir,name}=await parent(folder,path,true);
  await dir.getDirectoryHandle(name,{create:true});
}
export async function archiveAttachment(folder:DeviceFolder,file:File) {
  const dir=await folder.getDirectoryHandle("attachments",{create:true});
  const name=crypto.randomUUID()+"-"+file.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-150);
  await write(await dir.getFileHandle(name,{create:true}),file);
}

// Called only after the user explicitly confirms removal. Never permit deleting the workspace root.
export async function deleteWorkspaceEntry(folder:DeviceFolder,path:string,kind:"file"|"folder") {
  const {dir,name}=await parent(folder,path,false);
  if(kind==="folder") await dir.getDirectoryHandle(name);
  else await dir.getFileHandle(name);
  await dir.removeEntry(name,{recursive:kind==="folder"});
}
