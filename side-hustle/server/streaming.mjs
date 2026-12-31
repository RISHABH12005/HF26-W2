// Parse provider SSE and NDJSON without exposing reasoning, tool calls or raw errors.
const LIMIT=1_000_000;
const number=v=>typeof v==="number"&&Number.isFinite(v)&&v>=0?v:undefined;
export async function* providerEvents(response,kind,signal){
  if(!response.body)throw Error("Missing response body");
  const reader=response.body.getReader(),decoder=new TextDecoder();
  let buf="",fields=[],fieldSize=0;
  const line=function*(value){
    value=value.replace(/\r$/,"");
    if(kind==="ndjson"){if(value.trim())yield value;return;}
    if(!value){if(fields.length){yield fields.join("\n");fields=[];}fieldSize=0;return;}
    if(value.startsWith("data:")){fieldSize+=value.length;if(fieldSize>LIMIT)throw Error("Provider frame too large");fields.push(value.slice(5).replace(/^ /,""));}
  };
  try{
    while(true){
      signal.throwIfAborted();
      const {done,value}=await reader.read();
      if(done){buf+=decoder.decode();break;}
      buf+=decoder.decode(value,{stream:true});
      if(buf.length>LIMIT)throw Error("Provider frame too large");
      let end;
      while((end=buf.indexOf("\n"))>=0){const first=buf.slice(0,end);buf=buf.slice(end+1);yield* line(first);}
    }
    if(buf)yield* line(buf);
    if(kind==="sse"&&fields.length)yield fields.join("\n");
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export function normalizeProviderEvent(provider,data){
  if(data?.error||data?.type==="error")throw Error("AI provider rejected the stream.");
  if(provider==="anthropic"){
    const usage=data.type==="message_start"?data.message?.usage:data.type==="message_delta"?data.usage:undefined;
    return {delta:data.type==="content_block_delta"&&data.delta?.type==="text_delta"?data.delta.text:data.type==="content_block_start"&&data.content_block?.type==="text"?data.content_block.text:undefined,input:number(usage?.input_tokens),output:number(usage?.output_tokens),done:data.type==="message_stop"};
  }
  if(provider==="google"){
    const candidate=data.candidates?.[0],usage=data.usageMetadata,visible=(candidate?.content?.parts||[]).filter(part=>!part.thought&&typeof part.text==="string").map(part=>part.text).join("");
    return {delta:visible,input:number(usage?.promptTokenCount),output:number(usage?.candidatesTokenCount)!==undefined?usage.candidatesTokenCount+(number(usage.thoughtsTokenCount)||0):undefined,done:typeof candidate?.finishReason==="string"};
  }
  if(provider==="ollama-cloud"||provider==="ollama"){
    return {delta:data.message?.content,input:number(data.prompt_eval_count),output:number(data.eval_count),done:data.done===true};
  }
  return {delta:data.choices?.[0]?.delta?.content,input:number(data.usage?.prompt_tokens),output:number(data.usage?.completion_tokens),cost:number(data.usage?.cost),done:typeof data.choices?.[0]?.finish_reason==="string"&&!!data.choices?.[0]?.finish_reason};
}
export async function consumeProvider(response,provider,signal,onDelta){
  let answer="",inputTokens,outputTokens,reportedCost,done=false;
  const kind=provider==="ollama-cloud"||provider==="ollama"?"ndjson":"sse";
  for await(const raw of providerEvents(response,kind,signal)){
    if(raw==="[DONE]"){done=true;break;}
    const event=normalizeProviderEvent(provider,JSON.parse(raw));
    if(typeof event.delta==="string"&&event.delta){answer+=event.delta;if(answer.length>LIMIT)throw Error("Provider response too large");await onDelta(event.delta);}
    inputTokens=event.input??inputTokens;outputTokens=event.output??outputTokens;reportedCost=event.cost??reportedCost;done ||= Boolean(event.done);
  }
  signal.throwIfAborted();
  if(!done)throw Error("Provider stream ended before completion.");
  return {answer,inputTokens,outputTokens,reportedCost};
}
