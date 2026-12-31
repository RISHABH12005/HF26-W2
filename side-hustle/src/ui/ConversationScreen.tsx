import type {attachmentEvents} from "./ComposerAttachments";
import { ArrowDown, ArrowUp, Check, Command, Copy, Download, History, LoaderCircle, MessageSquare, Plus, Square, UserRound, Sparkles } from "lucide-react";
import { Children, createContext, isValidElement, useContext, useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type ReactElement, type RefObject } from "react";
import ReactMarkdown, {type Components} from "react-markdown";
import remarkGfm from "remark-gfm";
import {parseFlowchart} from "./flowchart";
import {FlowchartView} from "./FlowchartView";
import {CodeRun} from "./CodeRun";
import {InfoTip} from "./SettingsControls";
import type {CodeSegment} from "./highlight-code";
import { isFailedMessage, type Message } from "./history";

type CopyAction = (text:string)=>Promise<boolean>;
const CopyContext=createContext<CopyAction>(async()=>false);
type ComposerProps = {
  tools:{listening:boolean;button:ReactNode;events:ReturnType<typeof attachmentEvents>;active:string;details?:ReactNode}; input:string; inputRef:RefObject<HTMLTextAreaElement>; onChange:(value:string)=>void;
  onKeyDown:(event:KeyboardEvent<HTMLTextAreaElement>)=>void; onVoice:()=>void; onSend:()=>void;
  onCommands:()=>void; onInterrupt:()=>void;
  sending:boolean; busy:boolean; generationStatus:string; slashMenu:ReactNode;
};

export function ChatComposer({tools,input,inputRef,onChange,onKeyDown,onVoice,onSend,onCommands,onInterrupt,sending,busy,generationStatus,slashMenu}:ComposerProps) {
  return <form {...tools?.events} className="term-composer welcome-composer chat-composer" onSubmit={event=>{event.preventDefault();if(input.trim()&&!busy&&!tools?.listening)onSend();}}>
    {slashMenu}
      {tools?.details}
    <label className="welcome-sr-only" htmlFor="chat-message">Message My AI</label>
    <textarea id="chat-message" ref={inputRef} value={input} onChange={event=>onChange(event.target.value)} onKeyDown={onKeyDown} placeholder={tools?.listening?"Listening…":tools?.active||"Message My AI…"} rows={2}/>
    <div className="term-input-bottom welcome-controls">
      <div className="welcome-control-spacer"/>
      <button type="button" className="welcome-command" onClick={onCommands} aria-label="Open commands" title="Commands (Ctrl / ⌘ + K)"><Command size={17}/></button>
      {tools?.button}
      {sending&&!generationStatus?<button type="button" className="term-interrupt" aria-label="Interrupt response" title="Interrupt response (Esc)" onClick={onInterrupt}><Square size={13} fill="currentColor"/></button>:input.trim()&&!tools?.listening&&<button type="submit" disabled={busy} aria-label="Send message" title="Send message (Enter)"><ArrowUp size={18}/></button>}
    </div>
  </form>;
}

function HighlightedSnippet({raw,language}:{raw:string;language:string}){
  const [parts,setParts]=useState<CodeSegment[]|null>(null);
  useEffect(()=>{let active=true;setParts(null);void import("./highlight-code").then(mod=>mod.highlightSnippet(raw,language)).then(value=>{if(active)setParts(value);}).catch(()=>{});return()=>{active=false;};},[raw,language]);
  return <pre><code className={`language-${language}`}>{parts?parts.map((part,i)=>part.className?<span className={part.className} key={i}>{part.text}</span>:part.text):raw}</code></pre>;
}
const fileExtensions:Record<string,string>={python:"py",py:"py",javascript:"js",js:"js",typescript:"ts",ts:"ts",java:"java",c:"c",cpp:"cpp","c++":"cpp",rust:"rs",go:"go",html:"html",css:"css",json:"json",sql:"sql",bash:"sh",shell:"sh",sh:"sh",markdown:"md",mermaid:"mmd",yaml:"yaml",xml:"xml"};
function downloadSnippet(raw:string,language:string){const url=URL.createObjectURL(new Blob([raw+"\n"],{type:"text/plain;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="snippet."+(fileExtensions[language.toLowerCase()]||"txt");a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function CodeBlock({children,onCopy}:{children:ReactNode;onCopy:CopyAction}) {
  const child=Children.toArray(children)[0];
  const code=isValidElement(child)?(child as ReactElement<{children?:ReactNode;className?:string}>).props:undefined;
  const raw=typeof code?.children==="string"?code.children.replace(/\n$/,""):"";
  const language=code?.className?.match(/(?:^|\s)language-([^\s]+)/)?.[1]||"Code";
  const chart=language.toLowerCase()==="mermaid"?parseFlowchart(raw):null;
  const runnable=/^(js|javascript)$/i.test(language)&&raw.length>0;
  return <div className="chat-code"><div className="chat-code-heading"><span>{language}</span><div className="code-heading-actions">{raw&&<button type="button" className="chat-action" aria-label="Download code" title="Download code file" onClick={()=>downloadSnippet(raw,language)}><Download size={14}/><span>Download</span></button>}<CopyButton text={raw} onCopy={onCopy} label="Copy code"/></div></div>
    {chart?<><FlowchartView chart={chart}/><details className="diagram-source"><summary>Diagram source</summary><pre>{children}</pre></details></>:<>{language.toLowerCase()==="mermaid"&&<small className="diagram-unsupported">Preview supports simple flowcharts; this diagram is shown as copyable source.</small>}{raw?<HighlightedSnippet raw={raw} language={language}/>:<pre>{children}</pre>}</>}
    {runnable&&<CodeRun code={raw}/>}
  </div>;
}
function CopyButton({text,onCopy,label="Copy message"}:{text:string;onCopy:CopyAction;label?:string}) {
  const [copied,setCopied]=useState(false);
  const timer=useRef<ReturnType<typeof setTimeout>>();
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  return <button type="button" className="chat-action" title={label} aria-label={label} onClick={async()=>{if(await onCopy(text)){clearTimeout(timer.current);setCopied(true);timer.current=setTimeout(()=>setCopied(false),1500);}}}>{copied?<Check size={14}/>:<Copy size={14}/>}<span>{copied?"Copied":"Copy"}</span></button>;
}

function MarkdownCode({children}:{children?:ReactNode}){
  const onCopy=useContext(CopyContext);
  return <CodeBlock onCopy={onCopy}>{children}</CodeBlock>;
}
// Keep renderer identities stable so snippet output and running workers survive
// unrelated chat state updates (autosave, usage, composer typing).
const markdownComponents:Components={
  pre:MarkdownCode,
  a:({href,children})=>href&&/^https?:\/\//i.test(href)?<a href={href} target="_blank" rel="noopener noreferrer">{children}</a>:<span>{children}</span>,
  img:({alt})=><span className="chat-image-placeholder">[Image{alt?": "+alt:""}]</span>,
  table:({children})=><div className="chat-table-wrap"><table>{children}</table></div>
};
export function MessageCard({message,onCopy}:{message:Message;onCopy:CopyAction}) {
  const assistant=message.role==="assistant";
  const failed=isFailedMessage(message);
  return <article className={"chat-message "+message.role} aria-label={failed?"Request failed":assistant?"My AI response":"Your message"}>
    <div className="chat-message-heading"><span className="chat-avatar" aria-hidden="true">{assistant?<Sparkles size={15}/>:<UserRound size={15}/>}</span><strong>{failed?"Request failed":assistant?"My AI":"You"}</strong>{assistant&&message.model&&<InfoTip label={"Model used for this reply: "+message.model} text={message.model}/>}</div>
    <div className={"chat-content "+(assistant?"chat-markdown":"chat-user-text")}>
      {assistant?<CopyContext.Provider value={onCopy}><ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={markdownComponents}>{message.content}</ReactMarkdown></CopyContext.Provider>:message.content}
    </div>
    {assistant&&!!message.sources?.length&&<details className="chat-sources"><summary>Sources supplied · {message.sources.length}</summary><ul>{message.sources.map((source,index)=><li key={index}>{source.split("\n").map((line,i)=>i && /^https?:\/\/[^\s]+$/i.test(line)
      ? <div key={i}><a href={line} target="_blank" rel="noopener noreferrer">{line}</a></div> : line)}</li>)}</ul></details>}
    <div className="chat-message-actions"><CopyButton text={message.content} onCopy={onCopy}/></div>
  </article>;
}

export function normalizeChatTitle(value:string):string {
  return value.trim().replace(/\s+/g," ").slice(0,120);
}

export function ChatTitle({title,onRename}:{title:string;onRename:(value:string)=>void}) {
  const [editing,setEditing]=useState(false);
  const [draft,setDraft]=useState("");
  const field=useRef<HTMLInputElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const restoreFocus=useRef(false);
  useEffect(()=>{
    if(editing) {field.current?.focus();field.current?.select();}
    else if(restoreFocus.current){restoreFocus.current=false;trigger.current?.focus();}
  },[editing]);
  function begin(){
    if(editing)return;
    setDraft(title||"New session");setEditing(true);
  }
  function finish(save:boolean,focus:boolean){
    const next=normalizeChatTitle(draft);
    if(save&&next&&next!==title)onRename(next);
    restoreFocus.current=focus;setEditing(false);
  }
  return <div className="chat-title">
    <MessageSquare size={16} aria-hidden="true"/>
    {editing?<input ref={field} className="chat-title-input" data-chat-title-edit aria-label="Rename conversation" maxLength={120} value={draft}
      onChange={event=>setDraft(event.target.value)} onBlur={()=>finish(false,false)}
      onKeyDown={event=>{
        if(event.nativeEvent.isComposing)return;
        if(event.key==="Enter"||event.key==="Escape"){event.preventDefault();event.stopPropagation();finish(event.key==="Enter",true);}
      }}/>:
      <h1><button type="button" ref={trigger} className="chat-title-trigger" title="Double-click to rename" aria-label={"Rename conversation: "+(title||"New session")}
        onDoubleClick={begin} onClick={event=>{if(event.detail===0)begin();}} onKeyDown={event=>{if(event.key==="F2"){event.preventDefault();begin();}}}>{title||"New session"}</button></h1>}
  </div>;
}

type ConversationProps=ComposerProps&{
  messages:readonly Message[]; title:string; stopping:boolean; streamedText?:string;
  onCopy:CopyAction; onNew:()=>void; onHistory:()=>void; onRename:(title:string)=>void;
};
export function ConversationScreen(props:ConversationProps) {
  const {messages,title,stopping,sending,generationStatus,streamedText,onCopy,onNew,onHistory,onRename,onCommands,busy}=props;
  const scroll=useRef<HTMLDivElement>(null);
  const follow=useRef(true);
  const [showLatest,setShowLatest]=useState(false);
  function jumpToLatest(){
    const el=scroll.current;if(!el)return;
    follow.current=true;el.scrollTop=el.scrollHeight;setShowLatest(false);
  }
  useEffect(()=>{if(follow.current||messages.at(-1)?.role==="user"&&sending)jumpToLatest();},[messages,sending,generationStatus,streamedText]);
  return <section className="term-conversation chat-redesigned" aria-label="Conversation">
    <header className="chat-header">
      <ChatTitle title={title} onRename={onRename}/>
      <div className="chat-header-actions"><button type="button" className="chat-icon-button" onClick={onNew} disabled={busy} aria-label="New session" title="New session"><Plus size={17}/></button><button type="button" className="chat-icon-button" onClick={onHistory} aria-label="Chat history" title="Chat history"><History size={17}/></button><button type="button" className="chat-icon-button" onClick={onCommands} aria-label="Commands" title="Commands"><Command size={17}/></button></div>
    </header>
    <div className="chat-scroll" ref={scroll} onScroll={event=>{const el=event.currentTarget;follow.current=el.scrollHeight-el.scrollTop-el.clientHeight<80;setShowLatest(!follow.current);}}>
      <div className="chat-thread">
        {messages.map((message,index)=><MessageCard key={index} message={message} onCopy={onCopy}/>)}
        {sending&&streamedText&&!generationStatus&&<article className="chat-message assistant" aria-label="Streaming response"><div className="chat-message-heading"><span className="chat-avatar" aria-hidden="true"><Sparkles size={15}/></span><strong>My AI</strong></div><div className="chat-content chat-user-text">{streamedText}</div></article>}
        {sending&&!generationStatus&&!streamedText&&<div className="chat-generation" role="status"><LoaderCircle className="term-spin" size={16}/> <span>Thinking…</span><small>Esc to interrupt</small></div>}
        {generationStatus&&<div className="chat-generation" role="status">{stopping&&<LoaderCircle className="term-spin" size={16}/>}<span>{generationStatus}</span></div>}
      </div>
    </div>
    <footer className="chat-footer">
      {showLatest&&<button type="button" className="chat-latest" onClick={jumpToLatest} aria-label="Jump to latest message"><ArrowDown size={16}/> Latest</button>}
      <ChatComposer {...props}/>
    </footer>
  </section>;
}
