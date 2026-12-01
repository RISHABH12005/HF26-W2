import { useEffect, useRef } from "react";
import { type AppCommand } from "./commands";
export function SlashMenu({ matches, activeIndex, choose, highlight }: {
  matches: AppCommand[]; activeIndex: number; choose: (command: AppCommand) => void; highlight: (index: number) => void;
}) {
  const selected = useRef<HTMLButtonElement>(null);
  useEffect(()=>{selected.current?.scrollIntoView({block:"nearest"});},[activeIndex]);
  return <div className="slash-menu" aria-label="Slash commands">
    <div className="slash-menu-header"><strong>Slash commands</strong><span>↑ ↓ navigate · Enter select · Esc dismiss</span></div>
    <div role="listbox" aria-label="Available slash commands" className="slash-menu-list">
      {matches.map((c,index) => <button type="button" role="option" ref={index===activeIndex ? selected : undefined} aria-selected={index===activeIndex} key={c.id} className={index===activeIndex ? "selected" : ""} onMouseEnter={()=>highlight(index)} onMouseDown={e=>e.preventDefault()} onClick={()=>choose(c)}>
        <span className="term-command-icon">{c.icon}</span><span><strong>{c.slash}</strong><small>{c.title}</small></span><kbd>{c.shortcut}</kbd>
      </button>)}
      {!matches.length && <p>No matching command. Press Esc to send this as ordinary text.</p>}
    </div>
  </div>;
}
