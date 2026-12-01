export type ImportEntry={path:string;file?:File};
const MAX_ENTRIES=250,MAX_TOTAL=100*1024*1024;
export function captureDrop(data:DataTransfer): Promise<ImportEntry[]> {
  // Capture handles synchronously while the drop event still grants access.
  const entries=Array.from(data.items||[]).filter(i=>i.kind==="file").map(i=>i.webkitGetAsEntry?.()).filter((e):e is FileSystemEntry=>!!e);
  const files=Array.from(data.files);
  return collect(entries,files);
}
async function collect(entries:FileSystemEntry[],files:File[]):Promise<ImportEntry[]> {
  const result:ImportEntry[]=[];let total=0;
  function add(entry:ImportEntry) {
    total+=entry.file?.size||0;
    if(result.length>=MAX_ENTRIES || total>MAX_TOTAL) throw Error("Import up to 250 entries and 100 MiB at a time.");
    result.push(entry);
  }
  async function walk(entry:FileSystemEntry,prefix:string,depth:number) {
    if(depth>20)throw Error("Folder nesting is too deep.");
    const path=prefix+entry.name;
    if(entry.isFile){
      const f=await new Promise<File>((resolve,reject)=>(entry as FileSystemFileEntry).file(resolve,reject));
      add({path,file:f});
    } else if(entry.isDirectory) {
      add({path});const reader=(entry as FileSystemDirectoryEntry).createReader();
      while(true){const batch=await new Promise<FileSystemEntry[]>((resolve,reject)=>reader.readEntries(resolve,reject));if(!batch.length)break;for(const child of batch)await walk(child,path+"/",depth+1);}
    }
  }
  if(entries.length){for(const entry of entries)await walk(entry,"",0);}
  else for(const file of files)add({path:file.webkitRelativePath||file.name,file});
  return result;
}
export function selectedFiles(files:FileList):ImportEntry[] {
  const list=Array.from(files);if(list.length>MAX_ENTRIES||list.reduce((n,f)=>n+f.size,0)>MAX_TOTAL)throw Error("Import up to 250 entries and 100 MiB at a time.");
  return list.map(file=>({path:file.webkitRelativePath||file.name,file}));
}
