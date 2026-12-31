import { Activity, Check, Info, RefreshCw, ChevronDown, ChevronRight, Cloud, Cpu, FolderOpen, Search, Settings2, X, ShieldCheck, Pencil, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import {createPortal} from "react-dom";

export type SettingsTab="connection"|"storage"|"usage";
const tabs = [
  {id:"connection",label:"Connection",icon:Cpu},
  {id:"storage",label:"Storage",icon:FolderOpen},
  {id:"usage",label:"Usage",icon:Activity}
] as const;

export function SettingsHeader({onClose}:{onClose:()=>void}) {
  return <div className="term-palette-title settings-header"><span className="settings-header-icon"><Settings2 size={19}/></span><div className="settings-header-text"><strong>Settings</strong></div><button type="button" onClick={onClose} aria-label="Close settings" title="Close (Esc)"><X size={17}/></button></div>;
}

export function SettingsTabs({active,tokenCount,onChange}:{active:SettingsTab;tokenCount:number;onChange:(tab:SettingsTab)=>void}) {
  function navigate(event:KeyboardEvent<HTMLButtonElement>,index:number){
    const next=event.key==="ArrowRight"?(index+1)%tabs.length:event.key==="ArrowLeft"?(index+tabs.length-1)%tabs.length:event.key==="Home"?0:event.key==="End"?tabs.length-1:-1;
    if(next<0)return;
    event.preventDefault();onChange(tabs[next].id);
    event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("[role=tab]")[next]?.focus();
  }
  return <div className="settings-tabs settings-nav" role="tablist" aria-label="Settings sections">{tabs.map(({id,label,icon:Icon},index)=><button key={id} id={"settings-tab-"+id} role="tab" type="button" aria-controls="settings-content" aria-selected={active===id} tabIndex={active===id?0:-1} onClick={()=>onChange(id)} onKeyDown={event=>navigate(event,index)}><Icon size={17} aria-hidden="true"/><span className="settings-tab-label">{label}</span>{id==="usage"&&<span className="settings-tab-count" title={tokenCount.toLocaleString()+" tokens this month"}>{tokenCount.toLocaleString()}</span>}</button>)}</div>;
}

export function ProviderModeCards({local,busy,onLocal,onCloud}:{local:boolean;busy:boolean;onLocal:()=>void;onCloud:()=>void}) {
  return <div className="provider-modes settings-provider-modes">
    <button type="button" aria-pressed={local} disabled={busy} onClick={onLocal}><span className="settings-card-icon"><Cpu size={20}/></span><span className="settings-card-copy"><strong>Local device</strong><small>Installed models</small></span><span className="settings-card-check">{local?<Check size={15}/>:<ChevronRight size={15}/>}</span></button>
    <button type="button" aria-pressed={!local} disabled={busy} onClick={onCloud}><span className="settings-card-icon"><Cloud size={20}/></span><span className="settings-card-copy"><strong>API / custom</strong><small>Your API key or URL</small></span><span className="settings-card-check">{!local?<Check size={15}/>:<ChevronRight size={15}/>}</span></button>
  </div>;
}

type ModelChoice=Pick<ModelOption,"id"|"label">&Partial<Pick<ModelOption,"price"|"requestPrice"|"billing">>;
import {displayModelName,modelBilling,type ModelOption} from "./providers";
export function modelListBilling(item:ModelChoice){const state=modelBilling({...item,price:item.price??null});return {state,label:state==="free"?"Free":state==="paid"?"Paid":state==="local"?"Local":state==="cloud"?"Account limits":state==="zero"?"Zero rate":"Unknown"};}
export function matchingModels(models:readonly ModelChoice[],query:string,selected:string){
  const term=query.trim().toLowerCase();
  const matches=models.filter(item=>!term||item.label.toLowerCase().includes(term)||item.id.toLowerCase().includes(term)||modelListBilling(item).label.toLowerCase().includes(term));
  const current=models.find(item=>item.id===selected);
  return {matches,options:current&&!matches.some(item=>item.id===selected)?[current,...matches]:matches};
}

export function SavedConnectionCard({label,model,busy,connected,onReplace,onDelete}:{label:string;model:string;busy:boolean;connected:boolean;onReplace:()=>void;onDelete:()=>void}){
  return <section className="saved-connection" aria-label="Saved API"><div className="saved-connection-top"><span className="saved-connection-icon"><ShieldCheck size={20}/></span><div><strong>{label}</strong><small>{connected?"Connected · encrypted":"Saved · encrypted"}</small></div></div>{model&&!connected&&<p className="saved-connection-model" title={model}>{model}</p>}<div className="saved-connection-actions"><button type="button" disabled={busy} onClick={onReplace}><Pencil size={15}/> Replace</button><button type="button" disabled={busy} onClick={onDelete}><Trash2 size={15}/> Delete</button></div></section>;
}

export function SettingsModelPicker({models,model,busy,onChange,onRefresh}:{models:readonly ModelChoice[];model:string;busy:boolean;onChange:(id:string)=>void;onRefresh?:()=>void}){
  const [query,setQuery]=useState("");const [open,setOpen]=useState(false);const [active,setActive]=useState(0);
  const id=useId(),input=useRef<HTMLInputElement>(null),list=useRef<HTMLDivElement>(null);
  const {matches}=matchingModels(models,query,model);
  const selected=models.find(item=>item.id===model);
  const index=Math.min(active,Math.max(0,matches.length-1));
  function close(){setOpen(false);setQuery("");}
  function show(){if(!busy&&!open){setOpen(true);setQuery("");setActive(Math.max(0,models.findIndex(item=>item.id===model)));}}
  function choose(item:ModelChoice){if(busy)return;onChange(item.id);close();}
  useEffect(()=>{if(busy)close();},[busy]);
  useEffect(()=>{if(open)list.current?.children[index]?.scrollIntoView({block:"nearest"});},[open,index,query]);
  function navigate(event:KeyboardEvent<HTMLInputElement>){
    if(event.key==="Escape"&&open){event.preventDefault();event.stopPropagation();close();return;}
    if(event.key==="ArrowDown"||event.key==="ArrowUp"){event.preventDefault();if(!open){show();return;}const step=event.key==="ArrowDown"?1:-1;setActive(Math.max(0,Math.min(matches.length-1,index+step)));return;}
    if(event.key==="Enter"&&open){event.preventDefault();if(matches[index])choose(matches[index]);}
  }
  return <section className="detected-models" aria-label="Detected models"><div className="detected-models-heading"><strong>Detected models <small>{models.length}</small></strong>{onRefresh&&<button type="button" className="model-refresh" aria-label="Refresh models" title="Refresh models" disabled={busy} onClick={onRefresh}><RefreshCw size={15} className={busy?"term-spin":undefined}/> Refresh</button>}</div>
    <div className="model-combobox" onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))close();}}>
      <div className="model-combobox-field"><Search size={16} aria-hidden="true"/><input ref={input} role="combobox" aria-label="Choose or search model" aria-autocomplete="list" aria-expanded={open} aria-controls={id} aria-activedescendant={open&&matches.length?`${id}-${index}`:undefined} autoComplete="off" disabled={busy} value={open?query:selected?displayModelName(selected.label):""} placeholder={open?"Search models…":"Choose a model"} onFocus={show} onClick={show} onChange={event=>{setOpen(true);setQuery(event.target.value);setActive(0);}} onKeyDown={navigate}/><button type="button" aria-label={open?"Close model list":"Open model list"} tabIndex={-1} disabled={busy} onMouseDown={event=>event.preventDefault()} onClick={()=>{if(open)close();else{show();input.current?.focus();}}}><ChevronDown size={17}/></button></div>
      {open&&<div className="model-combobox-list" id={id} ref={list} role="listbox" aria-label="Available models">{matches.map((item,i)=><div key={item.id} id={`${id}-${i}`} role="option" aria-selected={item.id===model} className={i===index?"active":undefined} title={item.id} onMouseEnter={()=>setActive(i)} onPointerDown={event=>event.preventDefault()} onClick={()=>choose(item)}><span>{displayModelName(item.label)}</span><span className="model-list-meta"><small className={"model-cost-chip "+modelListBilling(item).state}>{modelListBilling(item).label}</small>{item.id===model&&<Check size={15}/>}</span></div>)}{!matches.length&&<p role="status">No matching models.</p>}</div>}
    </div>
  </section>;
}

export function InfoTip({label,text,children}:{label:string;text:string;children?:React.ReactNode}){
  const [open,setOpen]=useState(false),[pos,setPos]=useState({left:8,top:8,above:false,width:230});
  const ref=useRef<HTMLButtonElement>(null),id=useId(),pinned=useRef(false);
  function place(){const el=ref.current;if(!el)return;const rect=el.getBoundingClientRect(),width=Math.min(240,window.innerWidth-16),above=rect.bottom>window.innerHeight/2;setPos({left:Math.max(8,Math.min(rect.left,window.innerWidth-width-8)),top:above?rect.top-6:rect.bottom+6,above,width});}
  function show(){place();setOpen(true);}
  function hide(){pinned.current=false;setOpen(false);}
  useEffect(()=>{if(!open)return;window.addEventListener("resize",place);window.addEventListener("scroll",place,true);return()=>{window.removeEventListener("resize",place);window.removeEventListener("scroll",place,true);};},[open]);
  return <span className="info-tip"><button ref={ref} type="button" className={children?"billing-info-button":undefined} aria-label={label} aria-describedby={open?id:undefined} onMouseEnter={show} onMouseLeave={()=>{if(!pinned.current&&document.activeElement!==ref.current)setOpen(false);}} onFocus={show} onBlur={hide} onClick={()=>{if(pinned.current){hide();}else{pinned.current=true;show();}}} onKeyDown={event=>{if(event.key==="Escape"){event.preventDefault();event.stopPropagation();hide();event.currentTarget.blur();}}}>{children||<Info size={14}/>}</button>{open&&typeof document!=="undefined"&&createPortal(<span className="floating-info-tip" role="tooltip" id={id} style={{left:pos.left,top:pos.top,width:pos.width,transform:pos.above?"translateY(-100%)":undefined}}>{text}</span>,document.body)}</span>;
}
