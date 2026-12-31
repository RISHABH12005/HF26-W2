import {useEffect,useId,useRef,useState} from "react";
import {FilePlus,FolderPlus,LoaderCircle,Plus, X} from "lucide-react";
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
  const [open,setOpen]=useState(false),menu=useRef<HTMLDivElement>(null),id=useId();
  useEffect(()=>{if(controls.busy)setOpen(false);},[controls.busy]);
  function choose(input:HTMLInputElement|null){setOpen(false);if(controls.ready())input?.click();}
  const directoryProps={webkitdirectory:"",directory:""};
  return <>
    <input ref={files} type="file" multiple hidden aria-label="Choose attachments" onChange={e=>{const result=Array.from(e.currentTarget.files||[]);e.currentTarget.value="";if(result.length)controls.files(result);}}/>
    <input ref={folder} type="file" multiple hidden {...directoryProps} aria-label="Choose attachment folder" onChange={e=>{
      const result=Array.from(e.currentTarget.files||[]).map(file=>({path:file.webkitRelativePath||file.name,file}));e.currentTarget.value="";
      if(result.length)controls.folder(result);else controls.error("This folder has no files.");
    }}/>
    <div ref={menu} className="composer-control-menu" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false);}} onKeyDown={e=>{if(e.key==="Escape"&&open){e.preventDefault();e.stopPropagation();setOpen(false);menu.current?.querySelector("button")?.focus();}}}>
      <button type="button" className="welcome-command quick-tools" aria-label="Add attachments" title="Attach files or folder" aria-expanded={open} aria-controls={id} disabled={controls.busy} onClick={()=>{if(controls.ready())setOpen(v=>!v);}}>{controls.reading?<LoaderCircle className="term-spin" size={17}/>:<Plus size={20}/>}</button>
      {open&&<div id={id} className="composer-action-popover" role="group" aria-label="Attachments"><button type="button" onClick={()=>choose(files.current)}><FilePlus size={16}/> Files</button><button type="button" onClick={()=>choose(folder.current)}><FolderPlus size={16}/> Folder</button></div>}
    </div>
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
