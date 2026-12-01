import { ArrowUp, ArrowUpRight, Bug, ChevronDown, Code2, Command, Cpu, Lightbulb } from "lucide-react";
import { type KeyboardEvent, type ReactNode, type RefObject } from "react";

const starters = [
  {title:"Build something",description:"Create an app or write code",icon:Code2,prompt:"Help me build a project. Start by asking what I want to create, then propose a clear implementation plan."},
  {title:"Debug a problem",description:"Find and fix what is broken",icon:Bug,prompt:"Help me debug a problem. Ask me for the relevant code, error message, and expected behaviour, then explain the fix."},
  {title:"Learn something",description:"Explore a topic step by step",icon:Lightbulb,prompt:"Help me understand a topic. Ask me which topic, then explain it step by step with practical examples."},
] as const;

type Props = {
  input:string;
  inputRef:RefObject<HTMLTextAreaElement>;
  onChange:(value:string)=>void;
  onKeyDown:(event:KeyboardEvent<HTMLTextAreaElement>)=>void;
  onSend:()=>void;
  onMode:()=>void;
  onModel:()=>void;
  onCommands:()=>void;
  onStorage:()=>void;
  mode:"Build"|"Plan";
  model:string;
  storageReady:boolean;
  busy:boolean;
  slashMenu:ReactNode;
};

export function WelcomeScreen({input,inputRef,onChange,onKeyDown,onSend,onMode,onModel,onCommands,onStorage,mode,model,storageReady,busy,slashMenu}:Props) {
  function chooseStarter(prompt:string){
    if(busy)return;
    // Preserve text already entered. A starter is a draft, never an automatic request.
    onChange(input.trim()?input+"\n\n"+prompt:prompt);
    inputRef.current?.focus();
  }
  return <section className="term-welcome welcome-redesigned" aria-labelledby="welcome-title">
    <div className="welcome-hero">
      <div className="welcome-mark" aria-hidden="true"><svg width="38" height="38" viewBox="0 0 48 48" fill="none"><path d="M24 3.5 43 14.5v19L24 44.5 5 33.5v-19L24 3.5Z" stroke="currentColor" strokeOpacity=".45" strokeWidth="1.5"/><path d="M24 11v26M11 17.5 37 30.5M37 17.5 11 30.5" stroke="currentColor" strokeOpacity=".55" strokeWidth="1.4" strokeLinecap="round"/><path d="M24 17.5 29.6 27h-11.2L24 17.5Z" fill="currentColor"/><circle cx="24" cy="24" r="3" fill="currentColor"/></svg></div>
      <h1 id="welcome-title" className="term-logo">My <span>AI</span></h1>
      <p className="term-subtitle">What would you like to work on today?</p>
    </div>
    <form className="term-welcome-input welcome-composer" onSubmit={event=>{event.preventDefault();onSend();}}>
      {slashMenu}
      <label className="welcome-sr-only" htmlFor="welcome-message">Message My AI</label>
      <textarea id="welcome-message" ref={inputRef} value={input} onChange={event=>onChange(event.target.value)} onKeyDown={onKeyDown} placeholder="Ask, create, or solve something…" rows={3}/>
      <div className="term-input-bottom welcome-controls">
        <button type="button" className="welcome-control welcome-mode" onClick={onMode} disabled={busy} aria-label={"Agent mode: "+mode}><span className="term-agent-dot"/><span>{mode}</span><ChevronDown size={13}/></button>
        <button type="button" className="welcome-control welcome-model" onClick={onModel} disabled={busy} title={model||"Choose model"} aria-label={model?"Select AI model: "+model:"Choose AI model"}><Cpu size={16}/><span>{model||"Choose model"}</span><ChevronDown size={13}/></button>
        <div className="welcome-control-spacer"/>
        <button type="button" className="welcome-command" onClick={onCommands} aria-label="Open commands" title="Commands (Ctrl / ⌘ + K)"><Command size={18}/></button>
        <button type="submit" disabled={!input.trim()||busy} aria-label="Send message"><ArrowUp size={20}/></button>
      </div>
    </form>
    <div className="welcome-starters" aria-label="Suggested starting prompts">
      {starters.map(({title,description,icon:Icon,prompt})=><button type="button" className="welcome-starter" key={title} disabled={busy} onClick={()=>chooseStarter(prompt)}>
        <span className="welcome-starter-icon"><Icon size={19}/></span>
        <span className="welcome-starter-text"><strong>{title}</strong><small>{description}</small></span>
        <ArrowUpRight size={15} className="welcome-starter-arrow" aria-hidden="true"/>
      </button>)}
    </div>
    {!storageReady&&<div className="term-provider-note">Choose where to save your data <button type="button" onClick={onStorage}>Select folder →</button></div>}
  </section>;
}
