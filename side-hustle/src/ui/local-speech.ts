import {bridgeRequest} from "./tools";
import {cloudTranscribe,type CloudSpeechConfig} from "./cloud-speech";
import type {SpeechInput,RecognitionEngine} from "./speech-input";

const MAX_MS=30_000;
const FORMATS=["audio/webm;codecs=opus","audio/ogg;codecs=opus","audio/mp4","audio/wav"];

/** Local-only recording. Browser permission is requested only after the Mic click.
 * No network fallback: an unreachable companion fails explicitly. */
export function localRecognition(token:string,cloud?:CloudSpeechConfig):RecognitionEngine{
  return class implements SpeechInput {
    lang=cloud?"cloud-auto":"auto";processLocally=!cloud;interimResults=false;continuous=false;
    detectedLanguage?:string;
    onstart?:()=>void;onprocessing?:()=>void;
    onresult:SpeechInput["onresult"]=()=>{};onend=()=>{};onerror:SpeechInput["onerror"]=()=>{};
    private controller=new AbortController();
    private stream?:MediaStream;private recorder?:MediaRecorder;private context?:AudioContext;
    private timeout?:ReturnType<typeof setTimeout>;private interval?:ReturnType<typeof setInterval>;
    private chunks:Blob[]=[];private total=0;private finalized=false;
    private cleanup(){clearTimeout(this.timeout);clearInterval(this.interval);this.stream?.getTracks().forEach(track=>track.stop());void this.context?.close().catch(()=>{});this.stream=undefined;this.context=undefined;}
    private fail(error:string){if(this.finalized)return;this.finalized=true;this.controller.abort();this.cleanup();if(this.recorder?.state==="recording")this.recorder.stop();this.onerror({error});}
    start(){void this.begin();}
    private async begin(){
      try{
        if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==="undefined")return this.fail("local-auto-unavailable");
        if(cloud){if(!cloud.allowed||!cloud.model.trim()||!cloud.key.trim())return this.fail("cloud-auto-consent");}
        else{if(!token.trim())return this.fail("local-auto-unavailable");const health=await bridgeRequest("health",token,{},fetch,this.controller.signal);
        if(this.controller.signal.aborted)return;if(health.speechAuto!==true)return this.fail("local-auto-unavailable");}
        const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
        if(this.controller.signal.aborted){stream.getTracks().forEach(track=>track.stop());return;}
        this.stream=stream;
        const mime=FORMATS.find(format=>MediaRecorder.isTypeSupported(format));
        if(!mime)return this.fail("local-auto-unavailable");
        const recorder=new MediaRecorder(stream,{mimeType:mime,audioBitsPerSecond:64000});this.recorder=recorder;
        recorder.ondataavailable=e=>{if(this.finalized||!e.data.size)return;this.total+=e.data.size;if(this.total>2_000_000)this.fail("audio-too-long");else this.chunks.push(e.data);};
        recorder.onerror=()=>this.fail("audio-capture");
        recorder.onstop=()=>{this.cleanup();if(!this.finalized)void this.finish(recorder.mimeType);};
        recorder.start(250);this.onstart?.();
        this.timeout=setTimeout(()=>this.stop(),MAX_MS);
        // End each turn after a short period of silence, or after the duration cap.
        // If Web Audio is blocked, the cap or explicit stop still ends recording.
        try{
          const context=new AudioContext();this.context=context;const analyser=context.createAnalyser();analyser.fftSize=1024;
          context.createMediaStreamSource(stream).connect(analyser);await context.resume();
          if(this.finalized||recorder.state!=="recording")return;
          const samples=new Float32Array(analyser.fftSize);let heard=false;let last=performance.now();
          this.interval=setInterval(()=>{if(context.state!=="running"||recorder.state!=="recording")return;analyser.getFloatTimeDomainData(samples);const rms=Math.sqrt(samples.reduce((v,x)=>v+x*x,0)/samples.length);if(rms>0.012){heard=true;last=performance.now();}else if(performance.now()-last>(heard?1400:8000)){heard?this.stop():this.fail("no-speech");}},100);
        }catch{/* Recording remains usable with the time cap. */}
      }catch(e){if(!this.controller.signal.aborted)this.fail(e instanceof DOMException&&e.name==="NotAllowedError"?"not-allowed":"local-auto-unavailable");}
    }
    stop(){if(this.finalized)return;if(this.recorder?.state==="recording")this.recorder.stop();else {this.abort();this.onend();}}
    abort(){if(this.finalized)return;this.finalized=true;this.controller.abort();if(this.recorder?.state==="recording")this.recorder.stop();this.cleanup();this.chunks=[];}
    private async finish(mime:string){
      try{
        this.onprocessing?.();const blob=new Blob(this.chunks,{type:mime});this.chunks=[];
        if(blob.size<100)return this.fail("no-speech");
        const bytes=new Uint8Array(await blob.arrayBuffer());let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
        const payload={audio:btoa(binary),mime};const result=cloud?await cloudTranscribe(cloud,payload,this.controller.signal):await bridgeRequest("transcribe",token,payload,fetch,this.controller.signal);
        if(this.finalized||this.controller.signal.aborted)return;
        if(typeof result.text!=="string"||!result.text.trim()||result.engine!==(cloud?"cloud-transcription":"local-whisper"))return this.fail("no-speech");
        this.detectedLanguage=typeof result.language==="string"?result.language:undefined;
        this.finalized=true;this.onresult({results:[[{transcript:result.text.trim()}]]});this.onend();
      }catch{if(!this.controller.signal.aborted)this.fail(cloud?"cloud-auto-failed":"local-auto-failed");}
    }
  };
}
