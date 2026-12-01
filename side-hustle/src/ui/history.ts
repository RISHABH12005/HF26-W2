export type Message = { role: "user" | "assistant"; content: string; model?: string; sources?: string[]; failed?: boolean };
// Old saved errors lacked a flag; recognize the exact previous generic error.
export function isFailedMessage(message:Message){
  return message.role==="assistant"&&(message.failed===true||message.content==="Ollama Cloud could not complete the chat request. Check model availability and retry.");
}
export function recentChatContext(messages:readonly Message[]){
  const result:Message[]=[];
  let pending:Message|undefined;
  for(const message of messages){
    if(message.role==="user"){pending=message;continue;}
    if(pending&&!isFailedMessage(message))result.push(pending,message);
    pending=undefined;
  }
  return result.slice(-4);
}
export type ChatSession = { id: string; title: string; updatedAt: number; messages: Message[] };
export const HISTORY_KEY = "side-hustle-history-v1";
const MAX_SESSIONS = 40;
const MAX_MESSAGES = 100;
const MAX_CHARS = 1_500_000;

function sanitizeSession(value: unknown): ChatSession | null {
  if (!value || typeof value !== "object") return null;
  const s = value as ChatSession;
  if (typeof s.id !== "string" || !s.id || s.id.length > 128 || typeof s.title !== "string" || typeof s.updatedAt !== "number" || !Number.isFinite(s.updatedAt) || !Array.isArray(s.messages)) return null;
  const messages: Message[] = s.messages.filter(m => m && ["user","assistant"].includes(m.role) && typeof m.content === "string")
    .slice(-MAX_MESSAGES).map(m => ({
      role: m.role, content: m.content.slice(0, 20_000),
      ...(isFailedMessage(m)?{failed:true}:{}),
      ...(typeof m.model === "string" ? {model:m.model.slice(0,200)} : {}),
      ...(Array.isArray(m.sources) ? {sources:m.sources.filter(x=>typeof x==="string").slice(0,6).map(x=>x.slice(0,250))} : {}),
    }));
  if (!messages.length) return null;
  return {id:s.id,title:s.title.slice(0,120),updatedAt:s.updatedAt,messages};
}
export function readHistory(value: unknown): ChatSession[] {
  if (!Array.isArray(value)) return [];
  const sorted = value.map(sanitizeSession).filter((v):v is ChatSession => v !== null).sort((a,b)=>b.updatedAt-a.updatedAt);
  const seen = new Set<string>();
  const result: ChatSession[] = [];
  let size = 2;
  for (const session of sorted) {
    if (seen.has(session.id) || result.length >= MAX_SESSIONS) continue;
    // Keep the most recent messages if the newest session alone exceeds the budget.
    while (result.length === 0 && session.messages.length > 1 && JSON.stringify(session).length > MAX_CHARS) session.messages.shift();
    const length = JSON.stringify(session).length + 1;
    if (size + length > MAX_CHARS) break;
    result.push(session); seen.add(session.id); size += length;
  }
  return result;
}
export function saveSession(history: ChatSession[], session: ChatSession): ChatSession[] {
  return readHistory([session, ...history.filter(s=>s.id!==session.id)]);
}
export function searchHistory(history: ChatSession[], query: string) {
  const q = query.toLowerCase().trim();
  return history.filter(s => !q || s.title.toLowerCase().includes(q) || s.messages.some(m=>m.content.toLowerCase().includes(q)));
}
