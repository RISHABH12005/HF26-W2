import { Mic, FileText, Globe, Link, Image, Plug, ChevronDown } from "lucide-react";
import "./tool-sections.css";
import { VoiceTools, type Conversation } from "./VoiceTools";
import { readPdf } from "./readPdf";
import { useEffect, useRef, useState } from "react";
import { bridgeRequest, filePayload, type Source } from "./tools";

export function ToolsPanel({ quickVoice, token, setToken, sources, setSources, archiveFile, reply, insert, conversation }: {
  quickVoice?: boolean; conversation: Conversation;
  reply: string; insert: (text: string) => void;
  token: string; setToken: (value: string) => void; sources: Source[]; setSources: (value: Source[]) => void; archiveFile: (file:File)=>Promise<void>;
}) {
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [visionModel, setVisionModel] = useState("");
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [url, setUrl] = useState("");
  const [kind, setKind] = useState<"website" | "github">("website");
  async function run(payload?: object) {
    setBusy(true); setError("");
    try {
      if (!payload) { await bridgeRequest("health", token, {}); setConnected(true); }
      else {
        if (sources.length >= 6) throw new Error("Remove a source before adding another (maximum six).");
        const result = await bridgeRequest("extract", token, payload);
        if (!mounted.current) return;
        setSources([...sources, {...result, id: crypto.randomUUID()}]);
        setConnected(true); setUrl("");
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Tool failed."); }
    finally { setBusy(false); }
  }
  if (quickVoice) return <div className="term-settings source-tools"><VoiceTools conversation={conversation} reply={reply} insert={insert}/></div>;
  return <div className="term-settings source-tools">
    <details className="tool-section">
      <summary><Mic size={17} aria-hidden="true"/>Voice chat & dictation<ChevronDown size={16} aria-hidden="true"/></summary>
      
    <VoiceTools conversation={conversation} reply={reply} insert={insert}/>
    </details>
    <details className="tool-section">
      <summary><FileText size={17} aria-hidden="true"/>Read a PDF<ChevronDown size={16} aria-hidden="true"/></summary>
      
    <div className="source-tool-card">
      <label>Read a text PDF in this browser
        <input type="file" accept=".pdf,application/pdf" disabled={busy || sources.length >= 6} onChange={async e => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (!file) return;
          setBusy(true); setError("");
          try {
            const source = await readPdf(file);
            if (mounted.current) setSources([...sources, source]);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not open PDF.");
          } finally { setBusy(false); }
        }}/>
      </label>
      <small>Up to 10 MB, 100 pages or 60,000 characters. Only text is attached. Cloud chats send selected excerpts to the provider.</small>
    </div>
    </details>
    <details className="tool-section">
      <summary><Globe size={17} aria-hidden="true"/>Web search<ChevronDown size={16} aria-hidden="true"/></summary>
      {!token.trim() && <small>Connect the local companion below to use this tool.</small>}
    <div className="source-tool-card">
      <label>Web search<input type="search" maxLength={300} placeholder="Search the web…" value={query} disabled={busy} onChange={e => setQuery(e.target.value)}/></label>
      <small>Choose DuckDuckGo or English Wikipedia. Only your search query goes to the chosen service. Up to five snippets and URLs will be attached to this chat.</small>
      <button type="button" disabled={busy || !token.trim() || !query.trim() || sources.length >= 6} onClick={() => void run({kind:"search", query:query.trim()})}>Search DuckDuckGo</button>
      <button type="button" disabled={busy || !token.trim() || !query.trim() || sources.length >= 6} onClick={() => void run({kind:"wikipedia", query:query.trim()})}>Search Wikipedia</button>
    </div>
    </details>
    <details className="tool-section">
      <summary><Image size={17} aria-hidden="true"/>Files, images & OCR<ChevronDown size={16} aria-hidden="true"/></summary>
      {!token.trim() && <small>Connect the local companion below to use this tool.</small>}
    <div className="source-tool-card">
      <strong>Read files & images</strong><small>PDF, text, code or image OCR · maximum 10 MB</small>
      <label>Optional local vision-model name<input value={visionModel} disabled={busy} onChange={e => setVisionModel(e.target.value)} placeholder="Leave blank for text OCR" /></label>
      <small>Use an installed Ollama model for image descriptions. Uploaded files are copied to your attachments folder.</small>
      <input type="file" aria-label="Attach document or image" disabled={busy || !token.trim() || sources.length >= 6} accept=".pdf,.txt,.md,.csv,.json,.xml,.yaml,.yml,.log,.py,.js,.ts,.tsx,.html,.css,.java,.c,.cpp,.rs,.go,.sql,.png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff" onChange={async e => {
        const file = e.currentTarget.files?.[0]; e.currentTarget.value = "";
        if (file) { setBusy(true); try { const payload=await filePayload(file); await archiveFile(file); await run({...payload, ...(visionModel.trim() ? {visionModel: visionModel.trim()} : {})}); } catch (err) { setError(err instanceof Error ? err.message : "File could not be read."); setBusy(false); } }
      }} />
    </div>
    </details>
    <details className="tool-section">
      <summary><Link size={17} aria-hidden="true"/>Website or GitHub link<ChevronDown size={16} aria-hidden="true"/></summary>
      {!token.trim() && <small>Connect the local companion below to use this tool.</small>}
    <div className="source-tool-card">
      <label>Read public source<select disabled={busy} value={kind} onChange={e => setKind(e.target.value as typeof kind)}><option value="website">Website (HTML/text)</option><option value="github">GitHub (repository or file)</option></select></label>
      <input type="url" aria-label="Source URL" disabled={busy} value={url} onChange={e => setUrl(e.target.value)} placeholder={kind === "github" ? "https://github.com/owner/repo" : "https://example.com/article"} />
      <button type="button" disabled={busy || !token.trim() || !url.trim() || sources.length >= 6} onClick={() => void run({kind, url: url.trim()})}>Extract source</button>
    </div>
    </details>
    <details className="tool-section">
      <summary><Plug size={17} aria-hidden="true"/>Local companion{connected ? " · Connected" : ""}<ChevronDown size={16} aria-hidden="true"/></summary>
      
    <details className="provider-help"><summary>Start the local companion</summary>
      <p>Clone the repository and open its side-hustle folder. Install Python 3.10+, Tesseract (for images and scanned PDFs), and run:</p>
      <code>python -m pip install -r companion/requirements.txt</code>
      <code>{`python companion/bridge.py --origin "${window.location.origin}"`}</code>
      <p>Copy the session token from the terminal. Keep it open and allow local-network access in the browser. Do not expose the companion to the internet.</p>
    </details>
    <label>Companion session token<input type="password" autoComplete="off" disabled={busy} value={token} onChange={e => { setToken(e.target.value); setConnected(false); }} placeholder="Paste token from your terminal" /></label>
    <button type="button" className="term-settings-connect" disabled={busy || !token.trim()} onClick={() => void run()}>{busy ? "Working…" : "Test connection"}</button>
    </details>
    {error && <p className="term-settings-error" role="alert">{error}</p>}
    <div className="provider-heading"><strong>Attached sources ({sources.length}/6)</strong>{sources.length > 0 && <button type="button" disabled={busy} onClick={() => setSources([])}>Clear all</button>}</div>
    {!sources.length && <p className="term-settings-note">No sources attached yet.</p>}
    {sources.map(s => <div className="source-tool-card" key={s.id}><strong>{s.label}</strong><small>{s.text.length.toLocaleString()} extracted characters{s.truncated ? " · truncated" : ""}</small><details><summary>View extracted text</summary><pre>{s.text.slice(0, 4000)}{s.text.length > 4000 ? "…" : ""}</pre></details><button type="button" disabled={busy} onClick={() => setSources(sources.filter(x => x.id !== s.id))}>Remove</button></div>)}
    <p className="term-settings-note">Sources stay with this chat. Remote models receive selected excerpts when you send a message.</p>
  </div>;
}

