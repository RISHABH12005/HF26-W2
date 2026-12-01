import { Activity, Check, ChevronRight, Cloud, Cpu, FolderOpen, Search, Settings2, X } from "lucide-react";
import { useState, type KeyboardEvent } from "react";

export type SettingsTab="connection"|"storage"|"usage";
const tabs = [
  {id:"connection",label:"Connection",icon:Cpu},
  {id:"storage",label:"Storage",icon:FolderOpen},
  {id:"usage",label:"Usage",icon:Activity}
] as const;

export function SettingsHeader({onClose}:{onClose:()=>void}) {
  return <div className="term-palette-title settings-header"><span className="settings-header-icon"><Settings2 size={19}/></span><div className="settings-header-text"><strong>Settings</strong><small>Manage your AI workspace</small></div><button type="button" onClick={onClose} aria-label="Close settings" title="Close (Esc)"><X size={17}/></button></div>;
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
    <button type="button" aria-pressed={local} disabled={busy} onClick={onLocal}><span className="settings-card-icon"><Cpu size={20}/></span><span className="settings-card-copy"><strong>Local device</strong><small>Installed Ollama models</small></span><span className="settings-card-check">{local?<Check size={15}/>:<ChevronRight size={15}/>}</span></button>
    <button type="button" aria-pressed={!local} disabled={busy} onClick={onCloud}><span className="settings-card-icon"><Cloud size={20}/></span><span className="settings-card-copy"><strong>API / custom</strong><small>Cloud and compatible servers</small></span><span className="settings-card-check">{!local?<Check size={15}/>:<ChevronRight size={15}/>}</span></button>
  </div>;
}

type ModelChoice={id:string;label:string};
export function matchingModels(models:readonly ModelChoice[],query:string,selected:string){
  const term=query.trim().toLowerCase();
  const matches=models.filter(item=>!term||item.label.toLowerCase().includes(term)||item.id.toLowerCase().includes(term));
  const current=models.find(item=>item.id===selected);
  return {matches,options:current&&!matches.some(item=>item.id===selected)?[current,...matches]:matches};
}

export function SettingsModelPicker({models,model,busy,onChange}:{models:readonly ModelChoice[];model:string;busy:boolean;onChange:(id:string)=>void}){
  const [query,setQuery]=useState("");
  const {matches,options}=matchingModels(models,query,model);
  return <>
    {models.length>8&&<div className="settings-model-search"><Search size={16} aria-hidden="true"/><input type="search" value={query} disabled={busy} placeholder="Find a detected model…" aria-label="Search detected models" onChange={e=>setQuery(e.target.value)}/>{query&&<button type="button" onClick={()=>setQuery("")} title="Clear model search" aria-label="Clear model search"><X size={15}/></button>}</div>}
    <label>Detected models · {models.length}<select disabled={busy} value={model} onChange={event=>onChange(event.target.value)}>{options.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
    {query.trim()&&<small className="settings-model-results" role="status">{matches.length?matches.length+" matching models":"No matching models. Your current selection is preserved."}</small>}
  </>;
}
