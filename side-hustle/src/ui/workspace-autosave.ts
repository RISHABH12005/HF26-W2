type PendingEdit={path:string;content:string;expected:string;write:(path:string,content:string,expected:string)=>Promise<void>};

/** Coalesce typing, serialize disk writes, retain failed edits and never drop newer text. */
export class WorkspaceAutosave {
  private pending=new Map<string,PendingEdit>();
  private committed=new Map<string,string>();
  private timer:ReturnType<typeof setTimeout>|undefined;
  private running:Promise<boolean>|null=null;
  private onSaved:(path:string,content:string)=>void;
  private onError:(path:string,error:unknown)=>void;
  private delay:number;
  constructor(onSaved:(path:string,content:string)=>void,onError:(path:string,error:unknown)=>void,delay=250){
    this.onSaved=onSaved;this.onError=onError;this.delay=delay;
  }
  get hasPending(){return this.pending.size>0;}
  draft(path:string){return this.pending.get(path)?.content??this.committed.get(path);}
  rebase(){if(!this.hasPending)this.committed.clear();}
  edit(path:string,content:string,expected:string,write:PendingEdit["write"]){
    expected=this.committed.get(path)??expected;
    const existing=this.pending.get(path);
    if(existing)existing.content=content;
    else if(content!==expected)this.pending.set(path,{path,content,expected,write});
    if(!this.hasPending)return;
    if(this.timer)clearTimeout(this.timer);
    this.timer=setTimeout(()=>{this.timer=undefined;void this.flush();},this.delay);
  }
  flush():Promise<boolean>{
    if(this.timer){clearTimeout(this.timer);this.timer=undefined;}
    if(this.running)return this.running;
    if(!this.hasPending)return Promise.resolve(true);
    const run=async()=>{
      const failed=new Set<string>();
      while(this.pending.size){
        const edit=Array.from(this.pending.values()).find(item=>!failed.has(item.path));
        if(!edit)break;
        const content=edit.content;
        try{
          if(content!==edit.expected)await edit.write(edit.path,content,edit.expected);
          edit.expected=content;
          this.committed.set(edit.path,content);
          if(edit.content===content)this.pending.delete(edit.path);
          this.onSaved(edit.path,content);
        }catch(error){
          this.onError(edit.path,error);
          failed.add(edit.path);
        }
      }
      return !this.hasPending;
    };
    // Resolve only after all edits queued during a write have also been committed.
    this.running=Promise.resolve().then(run).finally(()=>{this.running=null;});
    return this.running;
  }
}
