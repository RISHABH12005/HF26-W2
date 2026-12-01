import {lazy,Suspense,useEffect,useState} from "react";
import {Download,File,LoaderCircle} from "lucide-react";
import {type WorkspaceFile} from "./workspace-files";
const PdfViewer=lazy(()=>import("./PdfViewer"));
export default function WorkspacePreview({entry,file,error}:{entry:WorkspaceFile;file:File|null;error:string}) {
  const [url,setUrl]=useState("");
  useEffect(()=>{if(!file){setUrl("");return;}const next=URL.createObjectURL(file);setUrl(next);return ()=>URL.revokeObjectURL(next);},[file]);
  if(error)return <div className="term-file-editor-empty" role="alert">{error}</div>;
  if(!file)return <div className="term-file-editor-empty"><LoaderCircle className="term-spin" size={20}/> Loading local file…</div>;
  return <>
    {entry.kind==="pdf"?<Suspense fallback={<div className="term-file-editor-empty">Loading PDF viewer…</div>}><PdfViewer file={file}/></Suspense>:entry.kind==="image"?<div className="workspace-image-view">{url&&<img src={url} alt={entry.path}/>}</div>:<div className="term-file-editor-empty"><File size={32}/><span>This file is too large or not a supported text or preview format.</span></div>}
    <div className="workspace-editor-status"><span>{entry.kind==="pdf"?"PDF document":entry.kind==="image"?"Image":"Binary file"}</span><span>{(file.size/1024).toFixed(1)} KiB</span>{url&&<a href={url} download={file.name||entry.path.split("/").pop()}><Download size={14}/> Download original</a>}</div>
  </>;
}
