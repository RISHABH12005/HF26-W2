import { ArrowDown, ArrowUp, Check, ChevronDown, Command, Copy, Cpu, History, LoaderCircle, MessageSquare, Plus, Square, UserRound, Sparkles } from "lucide-react";
import { Children, isValidElement, useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type ReactElement, type RefObject } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Message } from "./history";

type CopyAction = (text:string)=>Promise<boolean>;
type ComposerProps = {
  input:string; inputRef:RefObject<HTMLTextAreaElement>; onChange:(value:string)=>void;
  onKeyDown:(event:KeyboardEvent<HTMLTextAreaElement>)=>void; onSend:()=>void;
  model:string; models:readonly {id:string;label:string}[]; onSelectModel:(model:string)=>void;
  onModel:()=>void; onCommands:()=>void; onInterrupt:()=>void;
  sending:boolean; busy:boolean; generationStatus:string; slashMenu:ReactNode;
};

export function ChatComposer({input,inputRef,onChange,onKeyDown,onSend,model,models,onSelectModel,onModel,onCommands,onInterrupt,sending,busy,generationStatus,slashMenu}:ComposerProps) {
  return <form className="term-composer welcome-composer chat-composer" onSubmit={event=>{event.preventDefault();if(input.trim()&&!busy)onSend();}}>
    {slashMenu}
    <label className="welcome-sr-only" htmlFor="chat-message">Message My AI</label>
    <textarea id="chat-message" ref={inputRef} value={input} onChange={event=>onChange(event.target.value)} onKeyDown={onKeyDown} placeholder="Message My AI…" rows={2}/>
    <div className="term-input-bottom welcome-controls">
      {models.length>0?<label className="welcome-control welcome-model is-connected" title={model||"Choose model"}>
        <Cpu size={15}/><span>{models.find(item=>item.id===model)?.label||model||"Choose model"}</span><ChevronDown size={12}/>
        <select aria-label="Select AI model" value={model} disabled={busy} onChange={event=>onSelectModel(event.target.value)}>
          {!model&&<option disabled value="">Choose model</option>}{models.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>:<button type="button" className="welcome-control welcome-model" onClick={onModel} disabled={busy} title="Connect a provider and choose a model" aria-label="Choose AI model"><Cpu size={15}/><span>Choose model</span><ChevronDown size={12}/></button>}
      <div className="welcome-control-spacer"/>
      <button type="button" className="welcome-command" onClick={onCommands} aria-label="Open commands" title="Commands (Ctrl / ⌘ + K)"><Command size={17}/></button>
      {sending&&!generationStatus?<button type="button" className="term-interrupt" aria-label="Interrupt response" title="Interrupt response (Esc)" onClick={onInterrupt}><Square size={13} fill="currentColor"/></button>:<button type="submit" disabled={!input.trim()||busy} aria-label="Send message" title="Send message (Enter)"><ArrowUp size={18}/></button>}
    </div>
  </form>;
}

function CodeBlock({children,onCopy}:{children:ReactNode;onCopy:CopyAction}) {
  const child=Children.toArray(children)[0];
  const code=isValidElement(child)?(child as ReactElement<{children?:ReactNode;className?:string}>).props:undefined;
  const raw=typeof code?.children==="string"?code.children.replace(/\n$/,""):"";
  const language=code?.className?.match(/(?:^|\s)language-([^\s]+)/)?.[1]||"Code";
  return <div className="chat-code"><div className="chat-code-heading"><span>{language}</span><CopyButton text={raw} onCopy={onCopy} label="Copy code"/></div><pre>{children}</pre></div>;
}

function CopyButton({text,onCopy,label="Copy message"}:{text:string;onCopy:CopyAction;label?:string}) {
  const [copied,setCopied]=useState(false);
  const timer=useRef<ReturnType<typeof setTimeout>>();
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  return <button type="button" className="chat-action" title={label} aria-label={label} onClick={async()=>{if(await onCopy(text)){clearTimeout(timer.current);setCopied(true);timer.current=setTimeout(()=>setCopied(false),1500);}}}>{copied?<Check size={14}/>:<Copy size={14}/>}<span>{copied?"Copied":"Copy"}</span></button>;
}

export function MessageCard({message,onCopy}:{message:Message;onCopy:CopyAction}) {
  const assistant=message.role==="assistant";
  return <article className={"chat-message "+message.role} aria-label={assistant?"My AI response":"Your message"}>
    <div className="chat-message-heading"><span className="chat-avatar" aria-hidden="true">{assistant?<Sparkles size={15}/>:<UserRound size={15}/>}</span><strong>{assistant?"My AI":"You"}</strong>{assistant&&message.model&&<span className="chat-model-tag" title={message.model}>{message.model}</span>}</div>
    <div className={"chat-content "+(assistant?"chat-markdown":"chat-user-text")}>
      {assistant?<ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={{
        pre:({children})=><CodeBlock onCopy={onCopy}>{children}</CodeBlock>,
        a:({href,children})=>href&&/^https?:\/\//i.test(href)?<a href={href} target="_blank" rel="noopener noreferrer">{children}</a>:<span>{children}</span>,
        img:({alt})=><span className="chat-image-placeholder">[Image{alt?": "+alt:""}]</span>,
        table:({children})=><div className="chat-table-wrap"><table>{children}</table></div>
      }}>{message.content}</ReactMarkdown>:message.content}
    </div>
    {assistant&&!!message.sources?.length&&<details className="chat-sources"><summary>Sources supplied · {message.sources.length}</summary><ul>{message.sources.map((source,index)=><li key={index}>{source}</li>)}</ul></details>}
    <div className="chat-message-actions"><CopyButton text={message.content} onCopy={onCopy}/></div>
  </article>;
}

type ConversationProps=ComposerProps&{
  messages:readonly Message[]; title:string; stopping:boolean;
  onCopy:CopyAction; onNew:()=>void; onHistory:()=>void;
};
export function ConversationScreen(props:ConversationProps) {
  const {messages,title,stopping,sending,generationStatus,onCopy,onNew,onHistory,onCommands,busy}=props;
  const scroll=useRef<HTMLDivElement>(null);
  const follow=useRef(true);
  const [showLatest,setShowLatest]=useState(false);
  function jumpToLatest(){
    const el=scroll.current;if(!el)return;
    follow.current=true;el.scrollTop=el.scrollHeight;setShowLatest(false);
  }
  useEffect(()=>{if(follow.current||messages.at(-1)?.role==="user"&&sending)jumpToLatest();},[messages,sending,generationStatus]);
  return <section className="term-conversation chat-redesigned" aria-label="Conversation">
    <header className="chat-header">
      <div className="chat-title"><MessageSquare size={16}/><h1 title={title}>{title||"New session"}</h1></div>
      <div className="chat-header-actions"><button type="button" className="chat-icon-button" onClick={onNew} disabled={busy} aria-label="New session" title="New session"><Plus size={17}/></button><button type="button" className="chat-icon-button" onClick={onHistory} aria-label="Chat history" title="Chat history"><History size={17}/></button><button type="button" className="chat-icon-button" onClick={onCommands} aria-label="Commands" title="Commands"><Command size={17}/></button></div>
    </header>
    <div className="chat-scroll" ref={scroll} onScroll={event=>{const el=event.currentTarget;follow.current=el.scrollHeight-el.scrollTop-el.clientHeight<80;setShowLatest(!follow.current);}}>
      <div className="chat-thread">
        {messages.map((message,index)=><MessageCard key={index} message={message} onCopy={onCopy}/>)}
        {sending&&!generationStatus&&<div className="chat-generation" role="status"><LoaderCircle className="term-spin" size={16}/> <span>Thinking…</span><small>Esc to interrupt</small></div>}
        {generationStatus&&<div className="chat-generation" role="status">{stopping&&<LoaderCircle className="term-spin" size={16}/>}<span>{generationStatus}</span></div>}
      </div>
    </div>
    <footer className="chat-footer">
      {showLatest&&<button type="button" className="chat-latest" onClick={jumpToLatest} aria-label="Jump to latest message"><ArrowDown size={16}/> Latest</button>}
      <ChatComposer {...props}/>
    </footer>
  </section>;
}
