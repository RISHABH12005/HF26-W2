export type ProviderName = "ollama" | "openai" | "anthropic" | "google" | "openrouter" | "ollama-cloud" | "compatible";
export type ModelCapabilities = {inputs?:string[];outputs?:string[];nativeTools?:boolean;methods?:string[]};
export type ModelOption = { capabilities?:ModelCapabilities; id: string; label: string; price: { inputPerMillion: number; outputPerMillion: number } | null; requestPrice?: number; billing?: "local" | "free" | "paid" | "cloud" | "unknown" };
export type ModelUsage = { spend: number; unknownRequests: number; inputTokens: number; outputTokens: number; requests: number; missingTokens: number };
export type UsageLedger = { month: string; models: Record<string, ModelUsage> };
export type KeyQuota = { limit: number | null; remaining: number | null; reset: string | null; freeTier: boolean | null; freeDaily?: {used:number;limit:number;remaining:number} };
export const providerNames: Record<ProviderName, string> = { ollama: "Ollama", openai: "OpenAI", anthropic: "Anthropic", google: "Google Gemini", openrouter: "OpenRouter", "ollama-cloud": "Ollama Cloud", compatible: "OpenAI-compatible" };
export const monthKey = () => new Date().toISOString().slice(0, 7);
export const emptyModelUsage = (): ModelUsage => ({ spend: 0, unknownRequests: 0, inputTokens: 0, outputTokens: 0, requests: 0, missingTokens: 0 });
export const emptyUsage = (): UsageLedger => ({ month: monthKey(), models: {} });
export const formatUsd = (amount: number) => amount===0?"$0":amount>0&&amount<0.0001?"<$0.0001":amount<0.01?`$${amount.toFixed(4)}`:`$${amount.toFixed(2)}`;
export const validNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
export const percentage = (used: number, limit: number) => Number.isFinite(limit) && limit > 0 ? used / limit * 100 : null;
export function localUrl(value: string) {
  let url: URL;
  try { url = new URL(value.trim()); } catch { throw new Error("Enter a local Ollama URL such as http://localhost:11434."); }
  if (!["http:", "https:"].includes(url.protocol) || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("Use a loopback Ollama address (localhost, 127.0.0.1 or [::1]), without a path or credentials.");
  }
  return url.origin;
}
export function ollamaModel(entry: { name: string; remote_host?: unknown; remote_model?: unknown; capabilities?:unknown }): ModelOption {
  const cloud = Boolean(entry.remote_host || entry.remote_model || /(?:^|[-:])cloud(?:$|[-:])/i.test(entry.name));
  const reported=Array.isArray(entry.capabilities)?entry.capabilities.filter((v):v is string=>typeof v==="string"&&/^[a-z_]{1,36}$/i.test(v)).slice(0,20):null;
  return { id: entry.name, label: entry.name, price: null, billing: cloud ? "cloud" : "local",...(reported?{capabilities:{methods:reported,nativeTools:reported.includes("tools")}}:{}) };
}
export function modelCapabilitiesLabel(model:ModelOption){
  const cap=model.capabilities;
  const native=cap?[cap.inputs?.length?`Input: ${cap.inputs.join(", ")}`:"",cap.outputs?.length?`Output: ${cap.outputs.join(", ")}`:"",cap.nativeTools===undefined?"":`Native tool calls: ${cap.nativeTools?"reported":"not reported"}`,cap.methods?.length?`Methods: ${cap.methods.join(", ")}`:""].filter(Boolean).join(". "):"";
  return (native||"The provider did not report detailed model capabilities.")+". Catalog information does not mean this app has implemented every modality. Chat uses text and app-level web/document excerpts for all models.";
}
export function modelBilling(model:ModelOption):"local"|"cloud"|"free"|"paid"|"unknown"|"zero" {
  if(model.billing==="local"||model.billing==="cloud")return model.billing;
  if(validNumber(model.requestPrice)&&model.requestPrice>0)return "paid";
  const price=model.price;
  if(price&&validNumber(price.inputPerMillion)&&validNumber(price.outputPerMillion)){
    if(price.inputPerMillion>0||price.outputPerMillion>0)return "paid";
    // Zero token rates alone are not proof of free requests.
    return model.billing==="free"?"free":"zero";
  }
  return model.billing==="free"||model.billing==="paid"?model.billing:"unknown";
}
export function billingLabel(provider: ProviderName, model: ModelOption) {
  const billing=modelBilling(model);
  if(validNumber(model.requestPrice)&&model.requestPrice>0&&(!model.price||(model.price.inputPerMillion===0&&model.price.outputPerMillion===0)))return "Request fee";
  return billing==="local"?"Local":billing==="cloud"?"Account limits":billing==="free"?"Free":billing==="zero"?"Zero token rate":billing==="paid"?(provider==="google"?"Paid rate / free tier may apply":"Paid rate"):"Pricing unknown";
}
export function displayModelName(label:string){return label.replace(/\s*\(free\)\s*$/i,"").trim()||label;}
export function getModelBillingLabel(provider: ProviderName, model: ModelOption,quota?:KeyQuota|null) {
  const label=billingLabel(provider,model),price=model.price;
  if(modelBilling(model)==="free"){
    if(provider==="openrouter"&&(model.id.endsWith(":free")||model.id==="openrouter/free")){
      const daily=quota?.freeDaily;
      return daily?`Free · OpenRouter free-model policy: 20 requests/min; ${daily.remaining}/${daily.limit} daily requests remaining (UTC; account-wide, exemptions may apply).`:`Free · OpenRouter free-model policy: 20 requests/min; daily account limit not reported.`;
    }
    return "Free · provider rate limit not reported.";
  }
  return label+(price?` · $${price.inputPerMillion} input / $${price.outputPerMillion} output per 1M tokens`:"")+(validNumber(model.requestPrice)&&model.requestPrice>0?` · $${model.requestPrice} per request`:"");
}
export function readUsage(value: unknown): UsageLedger {
  if (!value || typeof value !== "object") return emptyUsage();
  const candidate = value as UsageLedger;
  if (candidate.month !== monthKey() || !candidate.models || typeof candidate.models !== "object") return emptyUsage();
  const entries = Object.entries(candidate.models).filter(([key, entry]) => key.includes(":") && entry && Object.keys(emptyModelUsage()).every(field => validNumber(entry[field as keyof ModelUsage])));
  return { month: monthKey(), models: Object.fromEntries(entries) };
}
export function recordUsage(current: UsageLedger, provider: string, model: string, input: unknown, output: unknown, cost: unknown): UsageLedger {
  const base = current.month === monthKey() ? current : emptyUsage();
  const key = `${provider}:${model}`;
  const previous = base.models[key] || emptyModelUsage();
  return { ...base, models: { ...base.models, [key]: {
    spend: previous.spend + (validNumber(cost) ? cost : 0),
    unknownRequests: previous.unknownRequests + (validNumber(cost) ? 0 : 1),
    inputTokens: previous.inputTokens + (validNumber(input) ? input : 0),
    outputTokens: previous.outputTokens + (validNumber(output) ? output : 0),
    missingTokens: previous.missingTokens + (validNumber(input) && validNumber(output) ? 0 : 1),
    requests: previous.requests + 1,
  } } };
}
export function providerUsage(ledger: UsageLedger, provider: string, model?: string): ModelUsage {
  if (ledger.month !== monthKey()) return emptyModelUsage();
  if (model) return ledger.models[`${provider}:${model}`] || emptyModelUsage();
  return Object.entries(ledger.models).filter(([key]) => key.startsWith(`${provider}:`)).reduce((sum, [, usage]) => ({
    spend: sum.spend + usage.spend, unknownRequests: sum.unknownRequests + usage.unknownRequests,
    inputTokens: sum.inputTokens + usage.inputTokens, outputTokens: sum.outputTokens + usage.outputTokens,
    requests: sum.requests + usage.requests, missingTokens: sum.missingTokens + usage.missingTokens
  }), emptyModelUsage());
}



export type LastUsage = { input: number | null; output: number | null; context: number | null };
export function lastUsage(input: unknown, output: unknown, context: unknown): LastUsage {
  return {input:validNumber(input)?input:null,output:validNumber(output)?output:null,context:validNumber(context)&&context>0?context:null};
}
export function contextUsage(value: LastUsage | undefined) {
  return value && value.input !== null && value.output !== null && value.context !== null
    ? percentage(value.input + value.output, value.context) : null;
}
export function readLastUsages(value: unknown): Record<string, LastUsage> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([key, item]) =>
    key.includes(":") && item && typeof item === "object" && !Array.isArray(item)
  ).map(([key, item]) => [key, lastUsage(item.input, item.output, item.context)]));
}

