import {consumeProvider} from "./streaming.mjs";
// This router is mounted ONLY for the explicitly started local, loopback-only app.
// It never runs on hosted Vercel or accepts a caller-supplied destination.
export const LOCAL_DEVICE = process.env.SIDE_HUSTLE_LOCAL === "1" && !process.env.VERCEL;
const base = "http://127.0.0.1:11434";
export function isLocalOrigin(req, port) {
  return ["localhost", "127.0.0.1"].some(host =>
    req.get("host") === host + ":" + port && req.get("origin") === "http://" + host + ":" + port);
}
export function runtimeContext(data, model) {
  const normalize = name => name.split("/").at(-1).includes(":") ? name : name + ":latest";
  const running = Array.isArray(data?.models) && data.models.find(item => normalize(String(item.name || item.model || "")) === normalize(model));
  return Number.isInteger(running?.context_length) && running.context_length > 0 ? running.context_length : null;
}
export async function localDevice(req, res, port, fetcher = fetch) {
  if (!isLocalOrigin(req, port) || !req.is("application/json")) return res.status(403).json({error:"Local app origin required."});
  const action = req.params.action;
  if (!["models","chat","stop"].includes(action)) return res.sendStatus(404);
  const cancelled=new AbortController();
  const close=()=>{if(!res.writableEnded)cancelled.abort();};
  res.once?.("close",close);
  const signal=(ms)=>AbortSignal.any([cancelled.signal,AbortSignal.timeout(ms)]);
  try {
    if (action === "models") {
      const response = await fetcher(base + "/api/tags", {signal:signal(5000),redirect:"error"});
      if (!response.ok) throw new Error("Ollama model detection failed.");
      const data = await response.json();
      if (!Array.isArray(data.models)) throw new Error("Invalid model list.");
      return res.json(data);
    }
    const {model,messages,stream} = req.body || {};
    if(action==="stop"){
      if(typeof model!=="string"||! /^[A-Za-z0-9._:/-]{1,200}$/.test(model))return res.status(400).json({error:"Invalid model selection."});
      const response=await fetcher(base+"/api/generate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({model,keep_alive:0,stream:false}),signal:signal(15000),redirect:"error"});
      if(!response.ok)return res.status(502).json({error:"Ollama refused the model stop request."});
      const result=await response.json();
      if(!result.done||result.done_reason!=="unload")return res.status(502).json({error:"Ollama did not confirm model unload."});
      return res.json({done:true});
    }
    if (typeof model !== "string" || !/^[A-Za-z0-9._:/-]{1,200}$/.test(model) || !Array.isArray(messages) || messages.length > 26 ||
      messages.some(m => !m || !["user","assistant","system"].includes(m.role) || typeof m.content !== "string" || m.content.length > 40000))
      return res.status(400).json({error:"Invalid local chat request."});
    const response = await fetcher(base + "/api/chat", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({model,messages,stream:stream===true}),signal:signal(240000),redirect:"error"});
    if (!response.ok) return res.status(502).json({error:"Ollama rejected the request. Check the selected model and available memory."});
    let result;
    if(stream===true&&response.headers.get("content-type")?.includes("ndjson")){
      res.set({"Content-Type":"application/x-ndjson; charset=utf-8","Cache-Control":"no-store, no-transform"});res.flushHeaders();
      const out=await consumeProvider(response,"ollama",cancelled.signal,text=>res.write(JSON.stringify({kind:"delta",text})+"\n"));
      result={model,message:{content:out.answer},prompt_eval_count:out.inputTokens,eval_count:out.outputTokens};
    }else result=await response.json();
    try {
      const ps = await fetcher(base + "/api/ps", {signal:signal(5000),redirect:"error"});
      result.context_length = ps.ok ? runtimeContext(await ps.json(), model) : null;
    } catch { result.context_length = null; }
    cancelled.signal.throwIfAborted();
    if(res.headersSent)return res.end(JSON.stringify({kind:"done",data:result})+"\n");
    return res.json(result);
  } catch {
    if(cancelled.signal.aborted||res.destroyed)return;
    if(res.headersSent)return res.end(JSON.stringify({kind:"error",error:"Local Ollama stream interrupted."})+"\n");
    return res.status(502).json({error:"Ollama is not responding on this device. Start Ollama, run ollama list, and try again."});
  } finally {res.off?.("close",close);}
}

