import { ArrowUp, ChevronDown, Command, Cpu, Hammer, ListChecks } from "lucide-react";
import { type KeyboardEvent, type ReactNode, type RefObject } from "react";

type Props = {
  input:string;
  inputRef:RefObject<HTMLTextAreaElement>;
  onChange:(value:string)=>void;
  onKeyDown:(event:KeyboardEvent<HTMLTextAreaElement>)=>void;
  onSend:()=>void;
  onMode:(mode:"Build"|"Plan")=>void;
  onSelectModel:(model:string)=>void;
  models:readonly {id:string;label:string}[];
  onModel:()=>void;
  onCommands:()=>void;
  onStorage:()=>void;
  mode:"Build"|"Plan";
  model:string;
  storageReady:boolean;
  busy:boolean;
  slashMenu:ReactNode;
};

export function WelcomeScreen({input,inputRef,onChange,onKeyDown,onSend,onMode,onSelectModel,models,onModel,onCommands,onStorage,mode,model,storageReady,busy,slashMenu}:Props) {
  return <section className="term-welcome welcome-redesigned" aria-labelledby="welcome-title">
    <div className="welcome-hero">
      <div className="welcome-mark" aria-hidden="true"><svg width="38" height="38" viewBox="0 0 48 48" fill="none"><path d="M24 3.5 43 14.5v19L24 44.5 5 33.5v-19L24 3.5Z" stroke="currentColor" strokeOpacity=".45" strokeWidth="1.5"/><path d="M24 11v26M11 17.5 37 30.5M37 17.5 11 30.5" stroke="currentColor" strokeOpacity=".55" strokeWidth="1.4" strokeLinecap="round"/><path d="M24 17.5 29.6 27h-11.2L24 17.5Z" fill="currentColor"/><circle cx="24" cy="24" r="3" fill="currentColor"/></svg></div>
      <h1 id="welcome-title" className="term-logo">My <span>AI</span></h1>
      <p className="term-subtitle">What would you like to work on today?</p>
    </div>
    <form className="term-welcome-input welcome-composer" onSubmit={event=>{event.preventDefault();onSend();}}>
      {slashMenu}
      <label className="welcome-sr-only" htmlFor="welcome-message">Message My AI</label>
      <textarea id="welcome-message" ref={inputRef} value={input} onChange={event=>onChange(event.target.value)} onKeyDown={onKeyDown} placeholder={mode==="Build"?"Message My AI…":"What would you like to plan?"} rows={3}/>
      <div className="term-input-bottom welcome-controls">
        <label className={"welcome-control welcome-mode "+(mode==="Plan"?"is-plan":"is-build")} title={mode==="Build"?"Build · implement and solve tasks":"Plan · analyze before implementing"}>
          {mode==="Build"?<Hammer size={16}/>:<ListChecks size={16}/>}
          <span>{mode}</span><ChevronDown size={13}/>
          <select aria-label="Agent mode" value={mode} disabled={busy} onChange={event=>onMode(event.target.value as "Build"|"Plan")}>
            <option value="Build">Build</option><option value="Plan">Plan</option>
          </select>
        </label>
        {models.length>0?<label className="welcome-control welcome-model is-connected" title={model||"Choose model"}>
          <Cpu size={16}/><span>{models.find(item=>item.id===model)?.label||model||"Choose model"}</span><ChevronDown size={13}/>
          <select aria-label="Select AI model" value={model} disabled={busy} onChange={event=>onSelectModel(event.target.value)}>
            {!model&&<option disabled value="">Choose model</option>}{models.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>:<button type="button" className="welcome-control welcome-model" onClick={onModel} disabled={busy} title="Connect a provider and choose a model" aria-label="Choose AI model"><Cpu size={16}/><span>Choose model</span><ChevronDown size={13}/></button>}
        <div className="welcome-control-spacer"/>
        <button type="button" className="welcome-command" onClick={onCommands} aria-label="Open commands" title="Commands (Ctrl / ⌘ + K)"><Command size={18}/></button>
        <button type="submit" disabled={!input.trim()||busy} aria-label="Send message" title="Send message (Enter)"><ArrowUp size={20}/></button>
      </div>
    </form>
    {!storageReady&&<div className="term-provider-note">Choose where to save your data <button type="button" onClick={onStorage}>Select folder →</button></div>}
  </section>;
}
