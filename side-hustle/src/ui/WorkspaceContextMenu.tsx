import {useLayoutEffect,useRef,type ReactNode} from "react";
export type WorkspaceTarget = {path:string;kind:"file"|"folder"|"root"};
export type MenuPosition = {x:number;y:number;target:WorkspaceTarget};
export type MenuAction = {label:string;icon:ReactNode;run:()=>void;disabled?:boolean;danger?:boolean;divider?:boolean};
export default function WorkspaceContextMenu({position,actions,close}:{position:MenuPosition;actions:MenuAction[];close:()=>void}) {
  const ref=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const menu=ref.current;if(!menu)return;
    const rect=menu.getBoundingClientRect();
    menu.style.left=Math.max(6,Math.min(position.x,window.innerWidth-rect.width-6))+"px";
    menu.style.top=Math.max(6,Math.min(position.y,window.innerHeight-rect.height-6))+"px";
    menu.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    function dismiss(e:PointerEvent){if(!menu?.contains(e.target as Node))close();}
    function resize(){close();}
    document.addEventListener("pointerdown",dismiss);
    window.addEventListener("resize",resize);
    return()=>{document.removeEventListener("pointerdown",dismiss);window.removeEventListener("resize",resize);};
  },[position]);
  return <div ref={ref} role="menu" aria-label="Workspace actions" className="workspace-context-menu" style={{left:position.x,top:position.y}} onContextMenu={e=>e.preventDefault()} onKeyDown={e=>{
    if(e.key==="Escape"){e.preventDefault();e.stopPropagation();close();return;}
    if(!["ArrowDown","ArrowUp","Home","End"].includes(e.key))return;
    e.preventDefault();e.stopPropagation();
    const buttons=Array.from(ref.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")||[]);
    const index=buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next=e.key==="Home"?0:e.key==="End"?buttons.length-1:(index+(e.key==="ArrowDown"?1:-1)+buttons.length)%buttons.length;
    buttons[next]?.focus();
  }}>
    <div className="workspace-menu-caption" title={position.target.path}>{position.target.kind==="root"?"Workspace":position.target.path.split("/").pop()}</div>
    {actions.map(action=><div key={action.label} className={action.divider?"workspace-menu-divider":undefined}><button type="button" role="menuitem" disabled={action.disabled} className={action.danger?"danger":undefined} onClick={()=>{close();action.run();}}>{action.icon}<span>{action.label}</span></button></div>)}
  </div>;
}
