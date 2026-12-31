import type {attachmentEvents} from "./ComposerAttachments";
import { Mic, ArrowUp, ChevronDown, Command, Cpu } from "lucide-react";
import { type KeyboardEvent, type ReactNode, type RefObject } from "react";

type Props = {
  tools:{listening:boolean;button:ReactNode;events:ReturnType<typeof attachmentEvents>;active:string;details?:ReactNode}; input:string;
  inputRef:RefObject<HTMLTextAreaElement>;
  onChange:(value:string)=>void;
  onKeyDown:(event:KeyboardEvent<HTMLTextAreaElement>)=>void;
  onVoice:()=>void; onSend:()=>void;
  onSelectModel:(model:string)=>void;
  models:readonly {id:string;label:string}[];
  onModel:()=>void;
  onCommands:()=>void;
  onStorage:()=>void;
  model:string;
  storageReady:boolean;
  storageLocked?:boolean;
  storageSetup?:boolean;
  busy:boolean;
  slashMenu:ReactNode;
};

export function WelcomeScreen({tools,input,inputRef,onChange,onKeyDown,onVoice,onSend,onSelectModel,models,onModel,onCommands,onStorage,model,storageReady,storageLocked,storageSetup,busy,slashMenu}:Props) {
  return <section className="term-welcome welcome-redesigned" aria-labelledby="welcome-title">
    <div className="welcome-hero">
      <div className="welcome-mark" aria-hidden="true"><svg width="38" height="38" viewBox="-24 -24 48 48" fill="none" stroke="currentColor" strokeWidth="1.35">
        <circle r="21" opacity=".75"/>
        {Array.from({length:6},(_,i)=><ellipse key={i} cy="-9.4" rx="9.2" ry="11.6" transform={`rotate(${i*60})`}/>)}
        <circle r="2.5" fill="currentColor" stroke="none"/>
      </svg></div>
      <h1 id="welcome-title" className="term-logo">My <span>AI</span></h1>
      <p className="term-subtitle">What would you like to work on today?</p>
    </div>
    <form {...tools?.events} className="term-welcome-input welcome-composer" onSubmit={event=>{event.preventDefault();onSend();}}>
      {slashMenu}
      {tools?.details}
      <label className="welcome-sr-only" htmlFor="welcome-message">Message My AI</label>
      <textarea id="welcome-message" ref={inputRef} value={input} onChange={event=>onChange(event.target.value)} onKeyDown={onKeyDown} placeholder={tools?.listening?"Listening…":tools?.active||"Message My AI…"} rows={3}/>
      <div className="term-input-bottom welcome-controls">
        {models.length>0?<label className="welcome-control welcome-model is-connected" title={model||"Choose model"}>
          <Cpu size={16}/><span>{models.find(item=>item.id===model)?.label||model||"Choose model"}</span><ChevronDown size={13}/>
          <select aria-label="Select AI model" value={model} disabled={busy} onChange={event=>onSelectModel(event.target.value)}>
            {!model&&<option disabled value="">Choose model</option>}{models.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>:<button type="button" className="welcome-control welcome-model" onClick={onModel} disabled={busy} title="Connect a provider and choose a model" aria-label="Choose AI model"><Cpu size={16}/><span>Choose model</span><ChevronDown size={13}/></button>}
        <div className="welcome-control-spacer"/>
        <button type="button" className="welcome-command" onClick={onCommands} aria-label="Open commands" title="Commands (Ctrl / ⌘ + K)"><Command size={18}/></button>
      {tools?.button}
      {!tools?.listening&&input.trim()&&<button type="button" className="welcome-command direct-mic" disabled={busy} onClick={onVoice} aria-label="Dictate additional text" title="Dictate additional text"><Mic size={17}/></button>}
        {tools?.listening?<button type="button" className="term-interrupt dictating" onClick={event=>{event.preventDefault();onVoice();}} aria-label="Stop dictation"><Mic size={18}/></button>:!input.trim()?<button type="submit" disabled={busy} aria-label="Dictate" title="Dictate" onClick={event=>{event.preventDefault();onVoice();}}><Mic size={18}/></button>:<button type="submit" disabled={!input.trim()||busy} aria-label="Send message" title="Send message (Enter)"><ArrowUp size={20}/></button>}
      </div>
    </form>
    {!storageReady&&<div className="term-provider-note">{storageLocked?"Your local data is locked":storageSetup?"Password encryption required":"Choose where to save your data"} <button type="button" onClick={onStorage}>{storageLocked?"Unlock →":storageSetup?"Set password →":"Select folder →"}</button></div>}
  </section>;
}
