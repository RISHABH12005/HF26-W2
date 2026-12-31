import {consumeChatResponse} from "./stream-response.ts";
export type Source = { id: string; label: string; text: string; kind: "file" | "website" | "github"; truncated: boolean };
export const BRIDGE_URL = "http://127.0.0.1:8765";
const STOP = new Set(["what","does","with","this","that","about","from","have","your","which","give","tell","explain","please","could","would","should","summarize","summary"]);
const terms = (text: string) => [...new Set(text.toLowerCase().match(/[\p{L}\p{N}_-]{3,}/gu) || [])].filter(w => !STOP.has(w));

export async function bridgeRequest(route: "health" | "extract" | "models" | "chat" | "ollama/models" | "ollama/chat" | "ollama/stop" | "transcribe" | "speak", token: string, body: object, fetcher = fetch, signal?:AbortSignal,onDelta?:(text:string)=>void) {
  if (!token.trim()) throw new Error("Start the local companion and paste its session token in Settings or Tools.");
  const timeout=AbortSignal.timeout(route === "health" || route === "ollama/models" ? 12000 : route === "ollama/chat" ? 255000 : route==="ollama/stop"?20000:150000);
  const options: RequestInit & { targetAddressSpace: "loopback" } = {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token.trim() },
    body: JSON.stringify(body), credentials: "omit", cache: "no-store", mode: "cors", redirect: "error",
    targetAddressSpace: "loopback", signal: signal?AbortSignal.any([signal,timeout]):timeout
  };
  let response: Response;
  try { response = await fetcher(BRIDGE_URL + "/" + route, options); }
  catch { signal?.throwIfAborted(); throw new Error("Local companion unreachable. Keep it running and allow this site's local-network permission."); }
  const data = onDelta?await consumeChatResponse(response,options.signal!,onDelta):await response.json();
  if (!response.ok) throw new Error(data.error || "Local companion request failed.");
  return data;
}

export async function filePayload(file: File) {
  if (file.size > 10_000_000) throw new Error("Files must be at most 10 MB.");
  const data = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let i = 0; i < data.length; i += 8192) binary += String.fromCharCode(...data.subarray(i, i + 8192));
  return {kind: "file", name: file.name, data: btoa(binary)};
}

/** Small-model lexical retrieval. Select bounded overlapping excerpts, not entire files. */
export function retrieveSources(sources: Source[], question: string, limit = 9_000) {
  if (!sources.length) return { text: "", labels: [] as string[] };
  const query = terms(question);
  const chunks = sources.flatMap((source, index) => {
    const result = [];
    for (let i = 0; i < source.text.length; i += 1300) {
      const text = source.text.slice(i, i + 1500);
      const words = new Set(terms(text));
      const score = query.reduce((sum, word) => sum + (words.has(word) ? 1 : 0), 0);
      result.push({ index, source, text, score, offset: i });
    }
    return result;
  });
  // Include one useful excerpt per source, then allocate remaining space by relevance.
  chunks.sort((a, b) => b.score - a.score || a.offset - b.offset);
  const first = sources.flatMap((_, i) => chunks.filter(c => c.index === i).slice(0, 1));
  const candidates = [...first, ...chunks.filter(c => !first.includes(c))];
  const labels = new Set<string>();
  let text = "";
  for (const chunk of candidates) {
    const label = chunk.source.label.replace(/[\r\n]/g, " ").slice(0, 220);
    const block = `\n[S${chunk.index + 1}] ${label} (text offset ${chunk.offset})\n${chunk.text}\n`;
    if (text.length + block.length > limit) continue;
    text += block;
    const links = chunk.source.kind==="website" && /^(Search|Wikipedia|Crawl): /.test(label)
      ? chunk.source.text.split("\n").filter(line=>/^https?:\/\/[^\s]+$/i.test(line)).slice(0,5)
      : chunk.source.kind!=="file" && /^https?:/.test(chunk.source.label) ? [chunk.source.label] : [];
    labels.add([`[S${chunk.index + 1}] ${label}`,...links].join("\n"));
  }
  return {text, labels: [...labels]};
}


