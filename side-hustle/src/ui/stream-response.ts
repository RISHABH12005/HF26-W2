const MAX_FRAME=1_000_000;
export async function consumeChatResponse(response:Response,signal:AbortSignal,delta:(text:string)=>void){
  if(!response.ok||!response.headers.get("content-type")?.includes("application/x-ndjson"))return response.json();
  if(!response.body)throw Error("Missing AI response stream.");
  const reader=response.body.getReader(),decoder=new TextDecoder();
  let buffer="",answer="",final:Record<string,any>|null=null;
  function line(value:string){
    if(!value.trim())return;
    const event=JSON.parse(value);
    if(event.kind==="delta"&&typeof event.text==="string"){answer+=event.text;if(answer.length>MAX_FRAME)throw Error("AI response too large.");delta(event.text);}
    else if(event.kind==="done"&&event.data&&typeof event.data==="object")final=event.data;
    else if(event.kind==="error")throw Error(typeof event.error==="string"?event.error:"AI stream interrupted.");
  }
  try{
    while(true){
      signal.throwIfAborted();
      const {value,done}=await reader.read();if(done){buffer+=decoder.decode();break;}
      buffer+=decoder.decode(value,{stream:true});if(buffer.length>MAX_FRAME)throw Error("AI response frame too large.");
      let end;while((end=buffer.indexOf("\n"))>=0){line(buffer.slice(0,end));buffer=buffer.slice(end+1);}
    }
    if(buffer)line(buffer);
    signal.throwIfAborted();if(!final)throw Error("The provider ended the stream before completion.");
    const finished=final as Record<string,any>;return {...finished,answer:answer||finished.answer};
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}

/** Direct native Ollama returns NDJSON; compatible hosts return SSE. A JSON
 * response to the same request is accepted, never followed by a second billable request. */
export async function consumeDirectStream(response:Response,signal:AbortSignal|undefined,variant:"ollama"|"compatible",onDelta:(text:string)=>void){
  const contentType=response.headers.get("content-type")||"";
  if(!response.ok||!(variant==="ollama"?contentType.includes("ndjson"):contentType.includes("event-stream")))return response.json();
  if(!response.body)throw Error("Missing provider stream.");
  const reader=response.body.getReader(),decoder=new TextDecoder();
  let buffer="",answer="",done=false,last:any={},usage:any={},fields:string[]=[],fieldSize=0;
  function packet(raw:string){
    if(raw==="[DONE]"){done=true;return;}
    const data=JSON.parse(raw);if(data.error)throw Error("The provider returned a stream error.");
    const text=variant==="ollama"?data.message?.content:data.choices?.[0]?.delta?.content;
    if(typeof text==="string"&&text){answer+=text;if(answer.length>MAX_FRAME)throw Error("Provider response too large.");onDelta(text);}
    if(variant==="ollama"){last=data;done ||= data.done===true;}
    else{usage=data.usage||usage;done ||= Boolean(data.choices?.[0]?.finish_reason);}
  }
  function line(value:string){
    value=value.replace(/\r$/,"");
    if(variant==="ollama"){if(value.trim())packet(value);return;}
    if(!value){if(fields.length)packet(fields.join("\n"));fields=[];fieldSize=0;}
    else if(value.startsWith("data:")){fieldSize+=value.length;if(fieldSize>MAX_FRAME)throw Error("Provider frame too large.");fields.push(value.slice(5).replace(/^ /,""));}
  }
  try{
    while(true){signal?.throwIfAborted();const {value,done}=await reader.read();if(done){buffer+=decoder.decode();break;}
      buffer+=decoder.decode(value,{stream:true});if(buffer.length>MAX_FRAME)throw Error("Provider response frame too large.");
      let end;while((end=buffer.indexOf("\n"))>=0){line(buffer.slice(0,end));buffer=buffer.slice(end+1);}}
    if(buffer)line(buffer);if(fields.length)packet(fields.join("\n"));
    signal?.throwIfAborted();if(!done)throw Error("Provider stream ended before completion.");
    return variant==="ollama"?{...last,message:{content:answer}}:{choices:[{message:{content:answer}}],usage};
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
