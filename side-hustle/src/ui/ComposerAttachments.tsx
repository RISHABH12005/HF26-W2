import {useRef} from "react";
import {FolderPlus,LoaderCircle,Plus, X} from "lucide-react";
import {captureDrop,type ImportEntry} from "./workspace-import";
import type {Source} from "./tools";

export type AttachmentControls={
  files:(files:File[])=>void;
  folder:(entries:ImportEntry[])=>void;
  ready:()=>boolean;
  busy:boolean;
  reading:boolean;
  error:(message:string)=>void;
};
export function AttachmentButtons({controls}: {controls:AttachmentControls}){
  const files=useRef<HTMLInputElement>(null),folder=useRef<HTMLInputElement>(null);
  const directoryProps={webkitdirectory:"",directory:""};
  return <>
    <input ref={files} type="file" multiple hidden aria-label="Choose attachments" onChange={e=>{const result=Array.from(e.currentTarget.files||[]);e.currentTarget.value="";if(result.length)controls.files(result);}}/>
    <input ref={folder} type="file" multiple hidden {...directoryProps} aria-label="Choose attachment folder" onChange={e=>{
      const result=Array.from(e.currentTarget.files||[]).map(file=>({path:file.webkitRelativePath||file.name,file}));e.currentTarget.value="";
      if(result.length)controls.folder(result);else controls.error("This folder has no files.");
    }}/>
    <button type="button" className="welcome-command quick-tools" aria-label="Add attachments" title="Attach files (any file type may be selected; unsupported formats are reported)" disabled={controls.busy} onClick={()=>{if(controls.ready())files.current?.click();}}>
      {controls.reading?<LoaderCircle className="term-spin" size={17}/>:<Plus size={20}/>}
    </button>
    <button type="button" className="welcome-command attachment-folder" aria-label="Attach folder" title="Choose a folder; you can also drag folders into the composer" disabled={controls.busy} onClick={()=>{if(controls.ready())folder.current?.click();}}><FolderPlus size={17}/></button>
  </>;
}
export function attachmentEvents(controls:AttachmentControls){
  return {
    onDragOver(e:React.DragEvent){if(e.dataTransfer.types.includes("Files"))e.preventDefault();},
    onDrop(e:React.DragEvent){
      if(!e.dataTransfer.types.includes("Files"))return;
      e.preventDefault();e.stopPropagation();if(controls.busy||!controls.ready())return;
      // captureDrop consumes native file/directory entries before the drag event ends.
      void captureDrop(e.dataTransfer).then(entries=>{
        if(entries.some(e=>!e.file||(e.file.webkitRelativePath||"").includes("/")||e.path.includes("/")))controls.folder(entries);
        else controls.files(entries.flatMap(e=>e.file?[e.file]:[]));
      }).catch(e=>controls.error(e instanceof Error?e.message:"Cannot read this dropped folder."));
    },
    onPaste(e:React.ClipboardEvent){
      if(!e.clipboardData.files.length)return;
      e.preventDefault();if(!controls.busy&&controls.ready())controls.files([...e.clipboardData.files]);
    }
  };
}
export function AttachmentChips({sources,remove,disabled}:{sources:Source[];remove:(id:string)=>void;disabled:boolean}){
  if(!sources.length)return null;
  return <div className="composer-attachments" aria-label="Attached sources">{sources.map(s=><span className="composer-attachment" key={s.id} title={s.label+(s.truncated?" · excerpts only":"")}><span>{s.label}{s.truncated?" · excerpts":""}</span><button type="button" disabled={disabled} aria-label={"Remove "+s.label} title={"Remove "+s.label} onClick={()=>remove(s.id)}><X size={13}/></button></span>)}</div>;
}
