import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { basicSetup, EditorView } from "codemirror";
import { Annotation, Compartment, EditorState } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import { languages } from "@codemirror/language-data";
import { LanguageDescription } from "@codemirror/language";
import { oneDark } from "@codemirror/theme-one-dark";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Code2, Eye, Columns2, FileText } from "lucide-react";
import { isMarkdown } from "./workspace-files";

const externalUpdate=Annotation.define<boolean>();
function CodeEditor({path,value,onChange,onSave,readOnly}:{path:string;value:string;onChange:(s:string)=>void;onSave:()=>void;readOnly:boolean}) {
  const host=useRef<HTMLDivElement>(null);
  const editor=useRef<EditorView|null>(null);
  const callbacks=useRef({onChange,onSave});
  callbacks.current={onChange,onSave};
  const editable=useRef(new Compartment());
  const readonlyRef=useRef(readOnly);readonlyRef.current=readOnly;
  const latest=useRef(value); latest.current=value;
  useEffect(()=>{
    if(!host.current)return;
    const language=new Compartment();
    let mounted=true;
    const view=new EditorView({parent:host.current,state:EditorState.create({doc:latest.current,extensions:[
      basicSetup,oneDark,language.of([]),editable.current.of([EditorState.readOnly.of(readonlyRef.current),EditorView.editable.of(!readonlyRef.current)]),
      EditorView.contentAttributes.of({"aria-label":"Edit "+path,spellcheck:"false"}),
      keymap.of([{key:"Mod-s",run:()=>{callbacks.current.onSave();return true;}}]),
      EditorView.updateListener.of(update=>{
        if(update.docChanged&&!update.transactions.some(tr=>tr.annotation(externalUpdate)))callbacks.current.onChange(update.state.doc.toString());
      }),
      EditorView.theme({"&":{height:"100%",backgroundColor:"#101115",fontSize:"14px"},".cm-scroller":{fontFamily:"'DM Mono', ui-monospace, monospace",lineHeight:"1.65"},".cm-gutters":{backgroundColor:"#141519",borderRight:"1px solid #272932"},".cm-content":{padding:"12px 0"},".cm-line":{padding:"0 12px"},".cm-activeLine":{backgroundColor:"#1c2026"},".cm-activeLineGutter":{backgroundColor:"#20232a"} })
    ]})});
    editor.current=view;
    const match=isMarkdown(path) ? LanguageDescription.matchLanguageName(languages,"Markdown") : LanguageDescription.matchFilename(languages,path);
    void match?.load().then(extension=>{if(mounted)view.dispatch({effects:language.reconfigure(extension)});}).catch(()=>{});
    return ()=>{mounted=false;editor.current=null;view.destroy();};
  },[path]);
  useEffect(()=>{
    const view=editor.current;
    if(view && view.state.doc.toString()!==value) view.dispatch({changes:{from:0,to:view.state.doc.length,insert:value},annotations:externalUpdate.of(true)});
  },[value]);
  useLayoutEffect(()=>{editor.current?.dispatch({effects:editable.current.reconfigure([EditorState.readOnly.of(readOnly),EditorView.editable.of(!readOnly)])});},[readOnly]);
  return <div className="workspace-code" ref={host}/>;
}

export default function WorkspaceEditor({path,value,onChange,onSave,readOnly=false}:{path:string;value:string;onChange:(s:string)=>void;onSave:()=>void;readOnly?:boolean}) {
  const [mode,setMode]=useState<"code"|"preview"|"split">("code");
  const markdown=isMarkdown(path);
  return <>
    {markdown && <div className="workspace-view-tabs" role="tablist" aria-label="Markdown view">
      <button role="tab" aria-selected={mode==="code"} onClick={()=>setMode("code")}><Code2 size={14}/> Code</button>
      <button role="tab" aria-selected={mode==="preview"} onClick={()=>setMode("preview")}><Eye size={14}/> Preview</button>
      <button role="tab" aria-selected={mode==="split"} onClick={()=>setMode("split")}><Columns2 size={14}/> Split</button>
    </div>}
    <div className={"workspace-editor-content"+(markdown&&mode==="split"?" split":"")}>
      {(!markdown||mode!=="preview")&&<CodeEditor path={path} value={value} onChange={onChange} onSave={onSave} readOnly={readOnly}/>}
      {markdown&&mode!=="code"&&<div className="workspace-markdown">
        <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={{
          // A local README cannot automatically load remote images or execute embedded HTML.
          img:({alt})=><span className="workspace-image-placeholder"><FileText size={14}/> {alt||"Image"} · external image not loaded</span>,
          a:({href,children})=><a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
        }}>{value}</ReactMarkdown>
      </div>}
    </div>
  </>;
}
