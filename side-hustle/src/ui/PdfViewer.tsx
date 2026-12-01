import {useEffect,useRef,useState} from "react";
import {getDocument,GlobalWorkerOptions,type PDFDocumentProxy,type RenderTask} from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import {ChevronLeft,ChevronRight,Minus,Plus,LoaderCircle} from "lucide-react";
GlobalWorkerOptions.workerSrc=workerUrl;

export default function PdfViewer({file}:{file:File}) {
  const [doc,setDoc]=useState<PDFDocumentProxy|null>(null);
  const [page,setPage]=useState(1);
  const [zoom,setZoom]=useState(100);
  const [error,setError]=useState("");
  const [rendering,setRendering]=useState(true);
  const viewportRef=useRef<HTMLDivElement>(null);
  const renderRef=useRef<RenderTask|null>(null);
  useEffect(()=>{
    let canceled=false;
    let task:ReturnType<typeof getDocument>|undefined;
    setDoc(null);setPage(1);setError("");setRendering(true);
    void file.arrayBuffer().then(data=>{
      if(canceled)return;
      const base=import.meta.env.BASE_URL+"pdf-assets/";
      task=getDocument({data:new Uint8Array(data),enableXfa:false,disableFontFace:false,
        cMapUrl:base+"cmaps/",cMapPacked:true,standardFontDataUrl:base+"standard_fonts/",wasmUrl:base+"wasm/",iccUrl:base+"iccs/"});
      return task.promise.then(result=>{if(!canceled)setDoc(result);});
    }).catch(e=>{if(!canceled){setError("Unable to open PDF: "+(e instanceof Error?e.message:String(e)));setRendering(false);}});
    return ()=>{canceled=true;renderRef.current?.cancel();void task?.destroy().catch(()=>{});};
  },[file]);
  useEffect(()=>{
    if(!doc||!viewportRef.current)return;
    let canceled=false;
    let task:RenderTask|undefined;
    const host=viewportRef.current;
    setRendering(true);setError("");
    void doc.getPage(page).then(pdfPage=>{
      if(canceled)return;
      const base=pdfPage.getViewport({scale:1});
      const fit=Math.min(1.5,Math.max(.2,(host.clientWidth-40)/base.width));
      const view=pdfPage.getViewport({scale:fit*zoom/100});
      const dpr=Math.min(devicePixelRatio||1,2);
      const canvas=document.createElement("canvas");
      canvas.width=Math.ceil(view.width*dpr);canvas.height=Math.ceil(view.height*dpr);
      canvas.style.width=view.width+"px";canvas.style.height=view.height+"px";
      canvas.setAttribute("aria-label","PDF page "+page);
      host.replaceChildren(canvas);
      task=pdfPage.render({canvas,viewport:view,transform:dpr===1?undefined:[dpr,0,0,dpr,0,0]});
      renderRef.current=task;
      return task.promise;
    }).then(()=>{if(!canceled)setRendering(false);}).catch(e=>{if(!canceled){setError("Unable to render page: "+(e instanceof Error?e.message:String(e)));setRendering(false);}});
    return ()=>{canceled=true;task?.cancel();};
  },[doc,page,zoom]);
  return <div className="workspace-pdf">
    <div className="workspace-pdf-toolbar">
      <button aria-label="Previous page" disabled={page<=1||!doc} onClick={()=>setPage(p=>p-1)}><ChevronLeft size={16}/></button>
      <span>Page {page} / {doc?.numPages||"–"}</span>
      <button aria-label="Next page" disabled={!doc||page>=doc.numPages} onClick={()=>setPage(p=>p+1)}><ChevronRight size={16}/></button>
      <span className="workspace-toolbar-spacer"/>
      <button aria-label="Zoom out" disabled={zoom<=50} onClick={()=>setZoom(z=>Math.max(50,z-25))}><Minus size={16}/></button>
      <button aria-label="Reset zoom" onClick={()=>setZoom(100)}>{zoom}%</button>
      <button aria-label="Zoom in" disabled={zoom>=200} onClick={()=>setZoom(z=>Math.min(200,z+25))}><Plus size={16}/></button>
    </div>
    {rendering&&<div className="workspace-pdf-message"><LoaderCircle className="term-spin" size={15}/> Rendering PDF locally…</div>}
    {error&&<div role="alert" className="term-workspace-error">{error} You can download the original file.</div>}
    <div className="workspace-pdf-page" ref={viewportRef}/>
  </div>;
}
