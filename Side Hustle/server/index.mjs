import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import OpenAI from "openai";
import { randomUUID } from "node:crypto";

const app = express();
const PORT = Number(process.env.PORT || 3000);
const here = path.dirname(fileURLToPath(import.meta.url));
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));

const sessions = new Map();
const workspace = new Map([
  ["README.md", "# Welcome to Side Hustle Code\n\nAn OpenCode-inspired AI coding workspace.\n"],
  ["src/app.ts", "export function greet(name: string): string {\n  return `Hello, ${name}!`;\n}\n"],
  ["package.json", JSON.stringify({ name: "your-project", private: true }, null, 2)]
]);
const workspaceFolders = new Set(["src"]);
const configured = () => Boolean(process.env.AI_API_KEY && process.env.AI_API_KEY !== "replace_me");
const listModels = () => process.env.AI_MODEL ? [process.env.AI_MODEL] : [];
const pricing = {
  openai: [
    ["gpt-6.2-astra", 8, 40], ["gpt-6.2-sol", 2, 10], ["gpt-6-astra", 10, 50],
    ["gpt-6.1-sol", 2, 10], ["gpt-6.1-terra", 1, 5], ["gpt-6-luna", 0.1, 0.5],
    ["gpt-6-sol", 2, 10], ["gpt-5.6-sol", 4, 20], ["gpt-5.6-terra", 2, 12],
    ["gpt-5.6-luna", 0.2, 1.2],
    ["gpt-5.5", 5, 30], ["gpt-5.4", 2.5, 15], ["gpt-5.4-mini", 0.75, 4.5],
    ["gpt-5.4-nano", 0.2, 1.25], ["gpt-5.2", 1.75, 14], ["gpt-5.1", 1.25, 10],
    ["gpt-5-mini", 0.25, 2], ["gpt-5-nano", 0.05, 0.4], ["gpt-5", 1.25, 10],
    ["gpt-4.1", 2, 8], ["gpt-4.1-mini", 0.4, 1.6], ["gpt-4.1-nano", 0.1, 0.4],
    ["gpt-4o-mini", 0.15, 0.6], ["gpt-4o", 2.5, 10]
  ],
  anthropic: [
    ["claude-fable-5-2", 8, 40], ["claude-mythos-5-2", 8, 40],
    ["claude-fable-5-1", 10, 50], ["claude-mythos-5-1", 10, 50],
    ["claude-opus-5-5", 4, 20], ["claude-opus-5", 5, 25],
    ["claude-opus-4-8", 5, 25], ["claude-sonnet-5-5", 2, 10],
    ["claude-sonnet-5", 2, 10], ["claude-sonnet-4-6", 3, 15],
    ["claude-sonnet-4-5", 3, 15], ["claude-haiku-5-5", 0.1, 0.5],
    ["claude-haiku-4-5", 1, 5]
  ],
  google: [
    ["gemini-4-carbon", 2, 10], ["gemini-4-argon", 2, 10],
    ["gemini-2.5-pro", 1.25, 10], ["gemini-2.5-flash-lite", 0.1, 0.4],
    ["gemini-2.5-flash", 0.3, 2.5], ["gemini-2.0-flash-lite", 0.075, 0.3],
    ["gemini-2.0-flash", 0.1, 0.4]
  ]
};
function getApiKey(req, provider) {
  const authorization = req.get("authorization") || "";
  const requestKey = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  const configuredProvider = process.env.AI_PROVIDER || "openai";
  return requestKey || (configured() && configuredProvider === provider ? process.env.AI_API_KEY : "");
}
function getPrice(provider, model) {
  if (provider === "google" && /^(gemini-4-carbon|gemini-4-argon)$/.test(model)
    && new Date().toISOString().slice(0, 10) >= "2026-12-01") {
    return { inputPerMillion: 4, outputPerMillion: 20 };
  }
  const matchingRate = (pricing[provider] || [])
    .sort((a, b) => b[0].length - a[0].length)
    .find(([id]) => model === id || model.startsWith(`${id}-`));
  return matchingRate ? { inputPerMillion: matchingRate[1], outputPerMillion: matchingRate[2] } : null;
}
function estimateCost(provider, model, inputTokens, outputTokens) {
  let rate = getPrice(provider, model);
  if (provider === "anthropic" && model.startsWith("claude-haiku-5-5") && inputTokens > 100_000) {
    rate = { inputPerMillion: 0.5, outputPerMillion: 2.5 };
  }
  if (!rate || !Number.isFinite(inputTokens) || !Number.isFinite(outputTokens)) return null;
  return (inputTokens * rate.inputPerMillion + outputTokens * rate.outputPerMillion) / 1_000_000;
}
function safeProviderStatus(status) {
  return status === 401 || status === 403 ? 401 : status === 429 ? 429 : 502;
}
function isValidWorkspacePath(value) {
  return typeof value === "string"
    && value.length > 0
    && value.length <= 180
    && !value.startsWith("/")
    && !value.includes("\\")
    && !/[\u0000-\u001f]/.test(value)
    && value.split("/").every(part => part && part !== "." && part !== "..");
}
function addParentFolders(entryPath) {
  const parts = entryPath.split("/");
  for (let i = 1; i < parts.length; i++) workspaceFolders.add(parts.slice(0, i).join("/"));
}
function hasFileParent(entryPath) {
  const parts = entryPath.split("/");
  for (let i = 1; i < parts.length; i++) {
    if (workspace.has(parts.slice(0, i).join("/"))) return true;
  }
  return false;
}
app.get("/api/health", (_req,res) => res.json({ok:true, providerConfigured:configured()}));
app.get("/api/config", (_req,res) => res.json({
  providerConfigured:configured(),
  provider:process.env.AI_PROVIDER || "openai",
  model:process.env.AI_MODEL || null,
  models:listModels()
}));
app.post("/api/models", async (req,res) => {
  const {provider} = req.body || {};
  if (!["openai", "anthropic", "google"].includes(provider)) return res.status(400).json({error:"Choose OpenAI, Anthropic, or Google."});
  const apiKey = getApiKey(req,provider);
  if (!apiKey) return res.status(401).json({error:"Add an API key to connect this provider."});
  const requests = {
    openai: {url:"https://api.openai.com/v1/models",headers:{Authorization:`Bearer ${apiKey}`}},
    anthropic: {url:"https://api.anthropic.com/v1/models?limit=1000",headers:{"x-api-key":apiKey,"anthropic-version":"2023-06-01"}},
    google: {url:"https://generativelanguage.googleapis.com/v1beta/models",headers:{"x-goog-api-key":apiKey}}
  };
  try {
    const response = await fetch(requests[provider].url,{headers:requests[provider].headers,signal:AbortSignal.timeout(15000)});
    if (!response.ok) return res.status(safeProviderStatus(response.status)).json({error:"The provider rejected the API key or model-list request. Check the key and account access."});
    const payload = await response.json();
    const entries = provider === "google" ? payload.models : payload.data;
    const models = (Array.isArray(entries) ? entries : [])
      .map(entry => provider === "google" ? {
        id:typeof entry.name === "string" ? entry.name.replace(/^models\//,"") : "",
        label:entry.displayName || entry.name,
        supported:!Array.isArray(entry.supportedGenerationMethods) || entry.supportedGenerationMethods.includes("generateContent")
      } : {
        id:entry.id,
        label:entry.display_name || entry.id,
        supported:true
      })
      .filter(entry => typeof entry.id === "string" && entry.id.length > 0 && entry.supported)
      .filter(entry => provider !== "openai" || /^(gpt-|o[1-9](?:-|$)|chatgpt-)/i.test(entry.id)
        && !/(audio|embedding|moderation|transcri|tts|whisper|realtime|image|search)/i.test(entry.id))
      .filter(entry => provider !== "google" || Array.isArray(payload.models)
        && payload.models.some(item => item.name === `models/${entry.id}` && item.supportedGenerationMethods?.includes("generateContent")))
      .map(({id,label}) => ({id,label,price:getPrice(provider,id)}))
      .sort((a,b) => a.label.localeCompare(b.label));
    if (!models.length) return res.status(502).json({error:"The provider returned no text-generation models for this API key."});
    res.json({models});
  } catch {
    res.status(502).json({error:"Could not reach the provider. Check your connection and try again."});
  }
});
app.get("/api/files", (_req,res) => res.json({
  files:[...workspace.entries()].map(([path,content])=>({path,content})),
  folders:[...workspaceFolders]
}));
app.put("/api/files", (req,res) => {
  const {path:filePath,content} = req.body || {};
  if(typeof filePath!=="string" || typeof content!=="string") return res.status(400).json({error:"path and content are required"});
  if(!isValidWorkspacePath(filePath) || content.length>500000) return res.status(400).json({error:"Invalid path or file too large"});
  if(workspaceFolders.has(filePath) || hasFileParent(filePath)) return res.status(409).json({error:"A folder already exists at that path"});
  if([...workspace.keys()].some(existingPath => existingPath.startsWith(`${filePath}/`))) return res.status(409).json({error:"A file already exists inside that folder path"});
  addParentFolders(filePath);
  workspace.set(filePath,content); res.json({ok:true,path:filePath});
});
app.post("/api/folders", (req,res) => {
  const {path:folderPath} = req.body || {};
  if(!isValidWorkspacePath(folderPath)) return res.status(400).json({error:"A valid relative folder path is required"});
  if(workspace.has(folderPath) || hasFileParent(folderPath)) return res.status(409).json({error:"A file already exists at that path"});
  if(workspaceFolders.has(folderPath)) return res.status(409).json({error:"Folder already exists"});
  addParentFolders(folderPath);
  workspaceFolders.add(folderPath);
  res.json({ok:true,path:folderPath});
});
app.post("/api/chat", async (req,res) => {
  const {message,sessionId,fileContext,model,provider,history:clientHistory} = req.body || {};
  if(typeof message!=="string" || !message.trim()) return res.status(400).json({error:"message is required"});
  if(message.length>20000) return res.status(400).json({error:"Message too long"});
  if(clientHistory!==undefined && (!Array.isArray(clientHistory) || clientHistory.length>24
    || clientHistory.some(item => !item || !["user","assistant"].includes(item.role) || typeof item.content!=="string" || item.content.length>20000))) {
    return res.status(400).json({error:"Conversation history is invalid or too long"});
  }
  const selectedProvider = ["openai","anthropic","google"].includes(provider) ? provider : (process.env.AI_PROVIDER || "openai");
  if(model!==undefined && (typeof model!=="string" || model.length>150 || !/^[A-Za-z0-9._:-]+$/.test(model))) return res.status(400).json({error:"Invalid model selection"});
  const id = typeof sessionId==="string" ? sessionId : randomUUID();
  const selectedModel = model || process.env.AI_MODEL;
  if(!selectedModel) return res.status(400).json({error:"Select a model in Settings before sending a message."});
  const apiKey = getApiKey(req,selectedProvider);
  if(!apiKey) return res.status(401).json({error:"Connect an AI provider in Settings before sending a message."});
  const previous = sessions.get(id);
  const storedHistory = previous?.provider === selectedProvider && previous?.model === selectedModel ? previous.messages : [];
  const history = Array.isArray(clientHistory) ? clientHistory : storedHistory;
  const system = "You are Side Hustle Code, a careful AI coding assistant inspired by coding-agent workflows. Help explain, plan, and implement software. Never claim tools were executed unless they were. The current sample workspace is memory-backed, has no arbitrary shell execution and cannot access the user's computer.\n\nWorkspace context:\n"+(typeof fileContext==="string"?fileContext.slice(0,30000):"(no selected file)");
  try {
    let answer;
    let inputTokens;
    let outputTokens;
    if(selectedProvider==="openai") {
      const ai = new OpenAI({apiKey,baseURL:configured() && process.env.AI_BASE_URL ? process.env.AI_BASE_URL : undefined});
      const completion = await ai.chat.completions.create({model:selectedModel,temperature:0.2,messages:[
        {role:"system",content:system},...history.slice(-12),{role:"user",content:message.trim()}
      ]});
      answer = completion.choices?.[0]?.message?.content || "";
      inputTokens = completion.usage?.prompt_tokens;
      outputTokens = completion.usage?.completion_tokens;
    } else if(selectedProvider==="anthropic") {
      const response = await fetch("https://api.anthropic.com/v1/messages",{
        method:"POST",
        headers:{"content-type":"application/json","x-api-key":apiKey,"anthropic-version":"2023-06-01"},
        body:JSON.stringify({model:selectedModel,max_tokens:4096,system,messages:[...history.slice(-12),{role:"user",content:message.trim()}]}),
        signal:AbortSignal.timeout(60000)
      });
      if(!response.ok) return res.status(safeProviderStatus(response.status)).json({error:"Anthropic rejected the request. Check model access, API key, and quota."});
      const result = await response.json();
      answer = Array.isArray(result.content) ? result.content.filter(part=>part.type==="text").map(part=>part.text).join("") : "";
      inputTokens = result.usage?.input_tokens;
      outputTokens = result.usage?.output_tokens;
    } else {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(selectedModel)}:generateContent`,{
        method:"POST",
        headers:{"content-type":"application/json","x-goog-api-key":apiKey},
        body:JSON.stringify({
          systemInstruction:{parts:[{text:system}]},
          contents:[...history.slice(-12),{role:"user",content:message.trim()}].map(item=>({role:item.role==="assistant"?"model":"user",parts:[{text:item.content}]}))
        }),
        signal:AbortSignal.timeout(60000)
      });
      if(!response.ok) return res.status(safeProviderStatus(response.status)).json({error:"Google rejected the request. Check model access, API key, and quota."});
      const result = await response.json();
      answer = result.candidates?.[0]?.content?.parts?.map(part=>part.text || "").join("") || "";
      inputTokens = result.usageMetadata?.promptTokenCount;
      outputTokens = result.usageMetadata?.candidatesTokenCount;
    }
    if(!answer) answer = "The model returned an empty response.";
    sessions.set(id,{provider:selectedProvider,model:selectedModel,messages:[...history.slice(-12),{role:"user",content:message.trim()},{role:"assistant",content:answer}]});
    res.json({
      sessionId:id,
      answer,
      model:selectedModel,
      usage:{
        inputTokens:Number.isFinite(inputTokens)?inputTokens:null,
        outputTokens:Number.isFinite(outputTokens)?outputTokens:null,
        costUsd:estimateCost(selectedProvider,selectedModel,inputTokens,outputTokens)
      }
    });
  } catch(err) {
    const status = safeProviderStatus(err?.status || err?.statusCode);
    res.status(status).json({error:"The AI provider request failed. Check the API key, model access, and account quota."});
  }
});
if (!process.env.VERCEL) {
  app.use(express.static(path.resolve(here,"../dist")));
  app.get("*path", (req,res,next) => req.path.startsWith("/api/") ? next() : res.sendFile(path.resolve(here,"../dist/index.html")));
  app.listen(PORT,"0.0.0.0",()=>console.log(`Side Hustle Code listening on ${PORT}`));
}

export default app;