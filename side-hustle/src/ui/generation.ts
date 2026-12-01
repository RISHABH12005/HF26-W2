export const DOUBLE_ESCAPE_MS = 900;
export type Generation = {controller:AbortController;unload?:()=>Promise<void>};
export type GenerationAction = {kind:"interrupt"|"stop";request:Generation}|null;

/** Own one request at a time. A second Esc is scoped to the just-interrupted turn. */
export class GenerationControl {
  private active:Generation|null=null;
  private interrupted:{request:Generation;at:number}|null=null;
  get running(){return this.active!==null;}
  start(unload?:()=>Promise<void>){
    const request={controller:new AbortController(),unload};
    this.active=request;
    this.interrupted=null;
    return request;
  }
  clearInterrupted(){this.interrupted=null;}
  finish(request:Generation){if(this.active===request)this.active=null;}
  press(now=Date.now()):GenerationAction {
    if(this.interrupted && now-this.interrupted.at<=DOUBLE_ESCAPE_MS){
      const {request}=this.interrupted;
      this.interrupted=null;
      return {kind:"stop",request};
    }
    if(!this.active || this.active.controller.signal.aborted)return null;
    const request=this.active;
    this.interrupted={request,at:now};
    request.controller.abort();
    return {kind:"interrupt",request};
  }
}
