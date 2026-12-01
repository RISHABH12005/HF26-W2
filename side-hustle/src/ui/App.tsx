import { type FormEvent, type KeyboardEvent as ReactKeyboardEvent, useEffect, useRef, useState } from "react";
import { ArrowUp, ChevronDown, ChevronRight, Command, CornerDownLeft, FileCode2, FileText, Folder, FolderOpen, GitBranch, LoaderCircle, MessageSquare, Plus, Save, Search, Settings2, Terminal, X } from "lucide-react";

type Message = { role: "user" | "assistant"; content: string };
type ProviderName = "ollama" | "openai" | "anthropic" | "google";
type ModelOption = { id: string; label: string; price: { inputPerMillion: number; outputPerMillion: number } | null };
type UsageTotals = { month: string; spend: number; unknownRequests: number; inputTokens: number; outputTokens: number };
type WorkspaceFile = { path: string; content: string };
type WorkspaceNode = { name: string; path: string; kind: "file" | "folder"; children?: WorkspaceNode[] };
const monthKey = () => new Date().toISOString().slice(0, 7);
const emptyUsage = (): UsageTotals => ({ month: monthKey(), spend: 0, unknownRequests: 0, inputTokens: 0, outputTokens: 0 });
const formatUsd = (amount: number) => amount < 0.01 ? `$${amount.toFixed(4)}` : `$${amount.toFixed(2)}`;
function getModelBillingLabel(provider: ProviderName, model: ModelOption) {
  if (provider === "ollama") return "Local · no provider API charge";
  if (!model.price) return "Price and free-tier status unknown · excluded from spend estimate";
  const rate = `$${model.price.inputPerMillion}/$${model.price.outputPerMillion} per 1M tokens`;
  if (provider === "google" && /^gemini-4-(carbon|argon)$/.test(model.id)) return `${rate} · paid-only model`;
  if (provider === "google") return `${rate} · free-tier access varies by model/account`;
  return `${rate} · published paid rate; account credits not checked`;
}
function isUsageTotals(value: unknown): value is UsageTotals {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.month === "string"
    && ["spend", "unknownRequests", "inputTokens", "outputTokens"].every(key => {
      const count = record[key];
      return typeof count === "number" && Number.isFinite(count) && count >= 0;
    });
}
const commands = [
  ["New session", "Start a fresh conversation", "new"],
  ["Switch model", "Choose an AI model", "model"],
  ["Switch agent", "Build or plan mode", "agent"],
  ["Open settings", "Provider and model configuration", "settings"],
  ["Search sessions", "Find a previous session", "search"],
  ["Show workspace files", "Browse available files", "files"],
];
function buildWorkspaceTree(files: WorkspaceFile[], folderPaths: string[]): WorkspaceNode[] {
  const roots: WorkspaceNode[] = [];
  const folders = new Map<string, WorkspaceNode>();
  const ensureFolder = (path: string): WorkspaceNode => {
    const existing = folders.get(path);
    if (existing) return existing;
    const parentSeparator = path.lastIndexOf("/");
    const node: WorkspaceNode = {
      name: path.slice(parentSeparator + 1),
      path,
      kind: "folder",
      children: [],
    };
    if (parentSeparator >= 0) ensureFolder(path.slice(0, parentSeparator)).children!.push(node);
    else roots.push(node);
    folders.set(path, node);
    return node;
  };

  folderPaths.forEach(ensureFolder);
  files.forEach(file => {
    const parentSeparator = file.path.lastIndexOf("/");
    if (parentSeparator < 0) {
      roots.push({ name: file.path, path: file.path, kind: "file" });
      return;
    }
    ensureFolder(file.path.slice(0, parentSeparator)).children!.push({
      name: file.path.slice(parentSeparator + 1),
      path: file.path,
      kind: "file",
    });
  });

  const sortNodes = (nodes: WorkspaceNode[]) => {
    nodes.sort((a, b) => a.kind === b.kind
      ? a.name.localeCompare(b.name)
      : a.kind === "folder" ? -1 : 1);
    nodes.forEach(node => { if (node.children) sortNodes(node.children); });
  };
  sortNodes(roots);
  return roots;
}

function WorkspaceTree({ nodes, expandedFolders, activeFilePath, onToggle, onSelect }: {
  nodes: WorkspaceNode[];
  expandedFolders: Set<string>;
  activeFilePath: string;
  onToggle: (path: string) => void;
  onSelect: (path: string) => void;
}) {
  if (!nodes.length) return <div className="term-file-tree-empty">This folder is empty.</div>;
  return <ul className="term-file-tree-list">{nodes.map(node => {
    const isFolder = node.kind === "folder";
    const isExpanded = expandedFolders.has(node.path);
    return <li key={node.path}>
      <button
        type="button"
        className={"term-file-tree-entry" + (node.path === activeFilePath ? " active" : "")}
        aria-expanded={isFolder ? isExpanded : undefined}
        onClick={() => isFolder ? onToggle(node.path) : onSelect(node.path)}
      >
        {isFolder
          ? <>{isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}{isExpanded ? <FolderOpen size={13} /> : <Folder size={13} />}</>
          : <FileCode2 size={13} />}
        <span>{node.name}</span>
      </button>
      {isFolder && isExpanded && <WorkspaceTree
        nodes={node.children || []}
        expandedFolders={expandedFolders}
        activeFilePath={activeFilePath}
        onToggle={onToggle}
        onSelect={onSelect}
      />}
    </li>;
  })}</ul>;
}

export default function App() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [provider, setProvider] = useState(false);
  const [providerKind, setProviderKind] = useState<ProviderName>("openai");
  const [providerApiKey, setProviderApiKey] = useState("");
  const [ollamaUrl, setOllamaUrl] = useState("http://localhost:11434");
  const [connecting, setConnecting] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  const [budget, setBudget] = useState("20");
  const [usage, setUsage] = useState<UsageTotals>(emptyUsage);
  const [usageHydrated, setUsageHydrated] = useState(false);
  const [model, setModel] = useState("");
  const [models, setModels] = useState<ModelOption[]>([]);
  const [mode, setMode] = useState<"Build" | "Plan">("Build");
  const [sessionTitle, setSessionTitle] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [workspaceFiles, setWorkspaceFiles] = useState<WorkspaceFile[]>([]);
  const [workspaceFolders, setWorkspaceFolders] = useState<string[]>([]);
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  const [activeFilePath, setActiveFilePath] = useState("");
  const [draftFileContent, setDraftFileContent] = useState("");
  const [creatingEntry, setCreatingEntry] = useState<"file" | "folder" | null>(null);
  const [entryPath, setEntryPath] = useState("");
  const [fileError, setFileError] = useState("");
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [savingFile, setSavingFile] = useState(false);
  const [palette, setPalette] = useState<"commands" | "models" | "agents" | "settings" | "search" | "files" | null>(null);
  const [query, setQuery] = useState("");
  const [activeCommandIndex, setActiveCommandIndex] = useState(0);
  const [toast, setToast] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/config").then(r => r.json()).then(d => {
      const configuredModel = typeof d.model === "string" ? d.model : "";
      const availableModels: ModelOption[] = Array.isArray(d.models)
        ? d.models.filter((entry: unknown): entry is string => typeof entry === "string" && entry.trim().length > 0)
          .map((id: string) => ({ id, label: id, price: null }))
        : [];
      setProvider(Boolean(d.providerConfigured));
      if (["openai", "anthropic", "google"].includes(d.provider)) setProviderKind(d.provider as ProviderName);
      setModels([...new Map((configuredModel ? [{ id: configuredModel, label: configuredModel, price: null }, ...availableModels] : availableModels).map(entry => [entry.id, entry])).values()]);
      setModel(configuredModel || availableModels[0]?.id || "");
    }).catch(() => setConnectionError("Could not load the app configuration."));
  }, []);
  useEffect(() => {
    try {
      const savedUsage = localStorage.getItem("side-hustle-usage");
      if (savedUsage) {
        const parsed: unknown = JSON.parse(savedUsage);
        if (!isUsageTotals(parsed)) throw new Error("Stored usage data is invalid.");
        if (parsed.month === monthKey()) setUsage(parsed);
      }
      const savedBudget = localStorage.getItem("side-hustle-budget");
      if (savedBudget && Number.isFinite(Number(savedBudget)) && Number(savedBudget) > 0) setBudget(savedBudget);
    } catch {
      setToast("Saved usage settings could not be read; starting with a fresh meter.");
    } finally {
      setUsageHydrated(true);
    }
  }, []);
  useEffect(() => {
    if (!usageHydrated) return;
    try {
      localStorage.setItem("side-hustle-usage", JSON.stringify(usage));
      localStorage.setItem("side-hustle-budget", budget);
    } catch {
      setToast("Usage could not be saved in this browser.");
    }
  }, [usage, budget, usageHydrated]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, sending]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openCommands(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") { e.preventDefault(); newSession(); }
      if (e.key === "Escape") setPalette(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  function notify(s: string) { setToast(s); window.setTimeout(() => setToast(""), 2400); }
  function openCommands() { setPalette("commands"); setQuery(""); setActiveCommandIndex(0); }
  function newSession() { setMessages([]); setInput(""); setSessionId(""); setSessionTitle(""); setPalette(null); setTimeout(() => inputRef.current?.focus(), 30); }
  function changeProvider(value: ProviderName) {
    setProviderKind(value);
    setProvider(false);
    setProviderApiKey("");
    setModels([]);
    setModel("");
    setConnectionError("");
  }
  async function connectProvider() {
    if (connecting) return;
    setConnecting(true);
    setConnectionError("");
    try {
      let foundModels: ModelOption[];
      if (providerKind === "ollama") {
        const baseUrl = ollamaUrl.trim().replace(/\/+$/, "");
        if (!/^https?:\/\/[^/]+(?::\d+)?$/i.test(baseUrl)) throw new Error("Enter a local Ollama URL such as http://localhost:11434.");
        const response = await fetch(`${baseUrl}/api/tags`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not connect to Ollama. Check that Ollama is running and allows this site origin.");
        foundModels = Array.isArray(data.models)
          ? data.models.filter((item: unknown) => typeof item === "object" && item !== null && "name" in item && typeof item.name === "string")
            .map((item: { name: string }) => ({ id: item.name, label: item.name, price: null }))
          : [];
        if (!foundModels.length) throw new Error("Ollama is reachable, but no models are installed. Run `ollama pull <model>` first.");
      } else {
        const response = await fetch("/api/models", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(providerApiKey.trim() ? { Authorization: `Bearer ${providerApiKey.trim()}` } : {}) },
          body: JSON.stringify({ provider: providerKind })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load provider models.");
        foundModels = Array.isArray(data.models) ? data.models : [];
      }
      setModels(foundModels);
      setModel(current => foundModels.some(item => item.id === current) ? current : foundModels[0].id);
      setProvider(true);
      setPalette(null);
      notify(`${providerKind === "ollama" ? "Ollama" : providerKind[0].toUpperCase() + providerKind.slice(1)} connected`);
    } catch (error) {
      setConnectionError(error instanceof Error ? error.message : "Could not connect to this provider.");
      setProvider(false);
    } finally {
      setConnecting(false);
    }
  }
  function handleComposerKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Tab") {
      event.preventDefault();
      setPalette("agents");
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void send();
    }
  }
  async function loadWorkspace() {
    setLoadingFiles(true);
    setFileError("");
    try {
      const response = await fetch("/api/files");
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load workspace files.");
      setWorkspaceFiles(Array.isArray(data.files) ? data.files : []);
      setWorkspaceFolders(Array.isArray(data.folders) ? data.folders : []);
      setExpandedFolders(new Set(["src"]));
    } catch (err) {
      setFileError(err instanceof Error ? err.message : "Unable to load workspace files.");
    } finally {
      setLoadingFiles(false);
    }
  }
  function openFiles() {
    setPalette("files");
    setQuery("");
    void loadWorkspace();
  }
  function runCommand(id: string) { setPalette(null); setQuery(""); if (id === "new") newSession(); else if (id === "model" && models.length > 1) setPalette("models"); else if (id === "agent") setPalette("agents"); else if (id === "settings") setPalette("settings"); else if (id === "search") setPalette("search"); else if (id === "files") openFiles(); }
  function selectWorkspaceFile(path: string) {
    const file = workspaceFiles.find(entry => entry.path === path);
    if (!file) return;
    setActiveFilePath(file.path);
    setDraftFileContent(file.content);
    setFileError("");
  }
  function toggleWorkspaceFolder(path: string) {
    setExpandedFolders(current => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }
  function expandWorkspacePath(path: string) {
    const parts = path.split("/");
    const next = new Set(expandedFolders);
    for (let i = 1; i < parts.length; i++) next.add(parts.slice(0, i).join("/"));
    setExpandedFolders(next);
  }
  async function saveWorkspaceFile() {
    if (!activeFilePath || savingFile) return;
    setSavingFile(true);
    setFileError("");
    try {
      const response = await fetch("/api/files", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: activeFilePath, content: draftFileContent }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to save file.");
      setWorkspaceFiles(current => current.map(file => file.path === activeFilePath
        ? { ...file, content: draftFileContent }
        : file));
      notify("File saved");
    } catch (err) {
      setFileError(err instanceof Error ? err.message : "Unable to save file.");
    } finally {
      setSavingFile(false);
    }
  }
  async function createWorkspaceEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const path = entryPath.trim();
    if (!path) return;
    setFileError("");
    try {
      const isFolder = creatingEntry === "folder";
      const response = await fetch(isFolder ? "/api/folders" : "/api/files", {
        method: isFolder ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isFolder ? { path } : { path, content: "" }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Unable to create ${creatingEntry}.`);
      if (isFolder) {
        setWorkspaceFolders(current => [...current, path]);
        expandWorkspacePath(path);
        notify("Folder created");
      } else {
        setWorkspaceFiles(current => [...current, { path, content: "" }]);
        setActiveFilePath(path);
        setDraftFileContent("");
        expandWorkspacePath(path);
        notify("File created");
      }
      setEntryPath("");
      setCreatingEntry(null);
    } catch (err) {
      setFileError(err instanceof Error ? err.message : `Unable to create ${creatingEntry}.`);
    }
  }
  const activeFile = workspaceFiles.find(file => file.path === activeFilePath);
  const workspaceTree = buildWorkspaceTree(workspaceFiles, workspaceFolders);
  async function send(value?: string) {
    const text = (value ?? input).trim(); if (!text || sending) return;
    setInput(""); const next = [...messages, { role: "user" as const, content: text }]; setMessages(next); setSending(true);
    if (!sessionTitle) setSessionTitle(text.length > 48 ? text.slice(0, 48) + "…" : text);
    try {
      if (!provider || !model) throw new Error("Connect a provider and select a model in Settings before sending a message.");
      const requestMessage = mode === "Plan" ? "[Plan mode: do not make changes. Analyze and propose a plan.]\n" + text : text;
      const fileContext = activeFile ? `Selected file: ${activeFile.path}\n\n${draftFileContent}` : "";
      const response = providerKind === "ollama"
        ? await fetch(`${ollamaUrl.trim().replace(/\/+$/, "")}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model,
            stream: false,
            messages: [
              { role: "system", content: `You are Side Hustle Code, a careful AI coding assistant. Never claim tools were executed unless they were. The workspace is memory-backed and cannot access the user's computer.\n\nWorkspace context:\n${fileContext || "(no selected file)"}` },
              ...messages.map(item => ({ role: item.role, content: item.content })),
              { role: "user", content: requestMessage }
            ]
          })
        })
        : await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(providerApiKey.trim() ? { Authorization: `Bearer ${providerApiKey.trim()}` } : {}) },
          body: JSON.stringify({ provider: providerKind, message: requestMessage, sessionId, model, history: messages, fileContext })
        });
      const data = await response.json();
      if (!response.ok) throw new Error(data.details || data.error || "Request failed. Check the AI provider configuration.");
      const answer = providerKind === "ollama" ? data.message?.content : data.answer;
      if (data.sessionId) setSessionId(data.sessionId);
      setMessages([...next, { role: "assistant", content: answer || "No response returned." }]);
      const inputTokens = providerKind === "ollama" ? data.prompt_eval_count : data.usage?.inputTokens;
      const outputTokens = providerKind === "ollama" ? data.eval_count : data.usage?.outputTokens;
      const cost = providerKind === "ollama" ? 0 : data.usage?.costUsd;
      setUsage(current => {
        const base = current.month === monthKey() ? current : emptyUsage();
        return {
          ...base,
          spend: base.spend + (Number.isFinite(cost) ? cost : 0),
          unknownRequests: base.unknownRequests + (providerKind !== "ollama" && !Number.isFinite(cost) ? 1 : 0),
          inputTokens: base.inputTokens + (Number.isFinite(inputTokens) ? inputTokens : 0),
          outputTokens: base.outputTokens + (Number.isFinite(outputTokens) ? outputTokens : 0)
        };
      });
    } catch (err) { setMessages([...next, { role: "assistant", content: err instanceof Error ? err.message : "Request failed. Check the AI provider configuration." }]); }
    finally { setSending(false); inputRef.current?.focus(); }
  }
  const filteredCommands = commands
    .filter(c => c[2] !== "model" || models.length > 1)
    .filter(c => (c[0] + " " + c[1]).toLowerCase().includes(query.toLowerCase()));
  const budgetAmount = Number(budget);
  const usagePercent = budgetAmount > 0 ? usage.spend / budgetAmount * 100 : 0;
  const handleCommandSearchKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (!filteredCommands.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveCommandIndex(index => (index + 1) % filteredCommands.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveCommandIndex(index => (index - 1 + filteredCommands.length) % filteredCommands.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      runCommand(filteredCommands[activeCommandIndex]?.[2] || filteredCommands[0][2]);
    }
  };
  return <div className="terminal-app">
    <header className="term-topbar">
      <div className="term-brand">
        <span className="term-brand-mark"><Terminal size={15} /></span>
        <span className="term-brand-name">Side Hustle <strong>Code</strong></span>
      </div>
      <span className="term-topbar-divider" />
      <button className="term-topbar-action term-workspace-link" onClick={openFiles}><Folder size={14} /> Workspace</button>
      <div className="term-topbar-spacer" />
      <button className="term-topbar-action term-commands-link" onClick={openCommands}><Command size={14} /><span>Commands</span><kbd>Ctrl K</kbd></button>
      <button className="term-topbar-icon" onClick={() => setPalette("settings")} aria-label="Settings"><Settings2 size={15} /></button>
    </header>
    <main className="term-main">
      {messages.length === 0 ? <section className="term-welcome">
        <div className="term-welcome-badge"><span /> YOUR AI CODING WORKSPACE</div>
        <div className="term-logo">Side Hustle <span>Code</span></div>
        <div className="term-subtitle">A focused space to think, build, and iterate.</div>
        <form className="term-welcome-input" onSubmit={e => { e.preventDefault(); void send(); }}><textarea ref={inputRef} value={input} onChange={e => setInput(e.target.value)} onKeyDown={handleComposerKeyDown} placeholder="What are we building today?" rows={3} /><div className="term-input-bottom"><span><span className="term-agent-dot" /> {mode}{model && <><span className="term-muted"> · </span>{model}</>}</span><button type="submit" disabled={!input.trim() || sending} aria-label="Send"><ArrowUp size={14} /></button></div></form>
        <div className="term-hint"><kbd>Enter</kbd> send <span className="term-hint-sep">·</span> <kbd>Tab</kbd> agents <span className="term-hint-sep">·</span> <kbd>Ctrl K</kbd> commands</div>
        {!provider && <div className="term-provider-note">AI provider not configured <button onClick={() => setPalette("settings")}>Configure <span>→</span></button></div>}
      </section> : <section className="term-conversation"><div className="term-conversation-head"><span><MessageSquare size={13} /> {sessionTitle || "New session"}</span><button onClick={openCommands}><Command size={13} /> Commands</button></div>
        {messages.map((m, i) => <article key={i} className={"term-message " + m.role}><div className="term-message-label">{m.role === "user" ? "› you" : "◆ assistant"} {m.role === "assistant" && model && <span>{model}</span>}</div><div className="term-message-body">{m.content.split("\n").map((line, n) => <p key={n}>{line || "\u00a0"}</p>)}</div>{m.role === "assistant" && <button className="term-copy" onClick={() => { void navigator.clipboard?.writeText(m.content); notify("Copied response"); }}><FileText size={12} /> Copy</button>}</article>)}
        {sending && <div className="term-thinking"><LoaderCircle size={13} className="term-spin" /> Thinking...</div>}<div ref={endRef} />
      </section>}
    </main>
    {messages.length > 0 && <footer className="term-footer"><form className="term-composer" onSubmit={e => { e.preventDefault(); void send(); }}><textarea ref={inputRef} value={input} onChange={e => setInput(e.target.value)} onKeyDown={handleComposerKeyDown} placeholder="Ask anything..." rows={2} /><div className="term-input-bottom"><button type="button" className="term-mode" onClick={() => setMode(v => v === "Build" ? "Plan" : "Build")}><span className="term-agent-dot" /> {mode} <ChevronDown size={11} /></button>{models.length > 1 ? <button type="button" className="term-model" onClick={() => setPalette("models")}>{model} <ChevronDown size={11} /></button> : model && <span className="term-model-label">{model}</span>}<span className="term-footer-spacer" /><span className="term-enter-hint"><kbd>Enter</kbd> send</span><button type="submit" disabled={!input.trim() || sending} aria-label="Send"><ArrowUp size={14} /></button></div></form><div className="term-footer-meta"><span><GitBranch size={11} /> main</span><span>{provider ? "● Connected" : "○ Not connected"}</span><button onClick={openCommands}><Command size={11} /> Commands</button></div></footer>}
    {palette && <div className="term-overlay" onMouseDown={e => { if (e.target === e.currentTarget) setPalette(null); }}><section className={"term-palette" + (palette === "files" ? " workspace" : "") + (palette === "settings" ? " settings" : "")}>
      <div className="term-palette-title">{palette === "commands" ? "Commands" : palette === "models" ? "Select model" : palette === "agents" ? "Select agent" : palette === "settings" ? "Settings" : palette === "search" ? "Search sessions" : "Workspace files"}<button onClick={() => setPalette(null)} aria-label="Close"><X size={13} /></button></div>
      {palette === "commands" && <><div className="term-palette-search"><Search size={13} /><input autoFocus value={query} onChange={e => { setQuery(e.target.value); setActiveCommandIndex(0); }} onKeyDown={handleCommandSearchKeyDown} placeholder="Type a command..." /></div><div className="term-palette-list">{filteredCommands.map((c, index) => <button key={c[2]} className={index === activeCommandIndex ? "selected" : ""} onMouseEnter={() => setActiveCommandIndex(index)} onClick={() => runCommand(c[2])}><span className="term-command-icon">{c[2] === "new" ? "+" : c[2] === "model" ? "◇" : c[2] === "settings" ? "⚙" : "›"}</span><span><strong>{c[0]}</strong><small>{c[1]}</small></span><CornerDownLeft size={12} /></button>)}</div>{!filteredCommands.length && <div className="term-palette-empty">No matching commands.</div>}</>}
      {palette === "models" && <div className="term-palette-list">{models.length ? models.map(item => <button key={item.id} className={item.id === model ? "selected" : ""} onClick={() => { setModel(item.id); setPalette(null); notify("Model selection updated"); }}><span className="term-command-icon">◇</span><span><strong>{item.label}</strong><small>{item.id === model ? "Current selection · " : ""}{getModelBillingLabel(providerKind, item)}</small></span>{item.id === model && <span className="term-orange">✓</span>}</button>) : <div className="term-palette-empty">No models configured.</div>}</div>}
      {palette === "agents" && <div className="term-palette-list">{["Build", "Plan"].map(m => <button key={m} onClick={() => { setMode(m as "Build" | "Plan"); setPalette(null); }}><span className="term-command-icon">›</span><span><strong>{m}</strong><small>{m === "Build" ? "Implement and solve tasks" : "Analyze and propose a plan"}</small></span>{m === mode && <span className="term-orange">✓</span>}</button>)}</div>}
      {palette === "settings" && <div className="term-settings">
        <Settings2 size={17} />
        <strong>AI provider configuration</strong>
        <label>Provider<select value={providerKind} onChange={event => changeProvider(event.target.value as ProviderName)}>
          <option value="ollama">Ollama (local)</option><option value="openai">OpenAI</option><option value="anthropic">Anthropic</option><option value="google">Google Gemini</option>
        </select></label>
        {providerKind === "ollama"
          ? <><label>Ollama URL<input value={ollamaUrl} onChange={event => setOllamaUrl(event.target.value)} placeholder="http://localhost:11434" /></label><p className="term-settings-note">On the Vercel preview, set Ollama's OLLAMA_ORIGINS to this exact origin and restart Ollama. The browser connects directly to your computer, not through the server; browser/network permissions may apply.</p><code>{window.location.origin}</code></>
          : <><label>API key<input type="password" autoComplete="off" value={providerApiKey} onChange={event => setProviderApiKey(event.target.value)} placeholder="Paste provider API key" /></label><p className="term-settings-note">The key stays in this tab's memory and is sent over HTTPS for provider requests; this app does not save it. Refreshing clears it. Provider APIs do not expose a common account-quota percentage.</p></>}
        <label>Monthly budget (USD)<input type="number" min="0.01" step="0.01" value={budget} onChange={event => setBudget(event.target.value)} /></label>
        <div className="term-usage-meter">
          <div><span>Estimated API spend this month</span><strong>{formatUsd(usage.spend)} / {budgetAmount > 0 ? formatUsd(budgetAmount) : "—"}</strong></div>
          <div className="term-usage-track"><span style={{ width: `${Math.min(100, Math.max(0, usagePercent))}%` }} /></div>
          <small>{usagePercent.toFixed(1)}% of budget · {usage.inputTokens + usage.outputTokens} tokens{usage.unknownRequests ? ` · ${usage.unknownRequests} request${usage.unknownRequests === 1 ? "" : "s"} excluded (unknown price)` : ""}</small>
          <small>Percent is estimated spend vs your budget, not provider quota. Published-rate estimates may differ from billing, discounts, credits, free quotas, or cached-token pricing.</small>
        </div>
        {connectionError && <p className="term-settings-error" role="alert">{connectionError}</p>}
        <div className="term-settings-actions">
          <button type="button" className="term-settings-connect" disabled={connecting || (providerKind !== "ollama" && !providerApiKey.trim() && !provider)} onClick={() => void connectProvider()}>{connecting ? "Connecting..." : provider ? "Refresh models" : "Connect and load models"}</button>
          {provider && <button type="button" onClick={() => { setProvider(false); setProviderApiKey(""); setModels([]); setModel(""); notify("Provider disconnected"); }}>Disconnect</button>}
        </div>
        {provider && <p className="term-settings-note">Connected to {providerKind === "ollama" ? "Ollama" : providerKind[0].toUpperCase() + providerKind.slice(1)}{model ? ` · ${model}` : ""}. Usage totals are stored only in this browser.</p>}
      </div>}
      {palette === "search" && <div className="term-settings"><Search size={16} /><p>Session history is not persisted between browser reloads in this version.</p><button onClick={() => { setPalette(null); notify("No saved sessions yet"); }}>Close</button></div>}
      {palette === "files" && <div className="term-workspace">
        <div className="term-workspace-toolbar">
          <div><Terminal size={13} /><span>Workspace</span></div>
          <button type="button" onClick={() => { setCreatingEntry("file"); setEntryPath(""); setFileError(""); }}><Plus size={12} /> File</button>
          <button type="button" onClick={() => { setCreatingEntry("folder"); setEntryPath(""); setFileError(""); }}><Plus size={12} /> Folder</button>
        </div>
        {creatingEntry && <form className="term-workspace-create" onSubmit={event => void createWorkspaceEntry(event)}>
          <label htmlFor="workspace-entry-path">New {creatingEntry} path</label>
          <div><input id="workspace-entry-path" autoFocus value={entryPath} onChange={event => setEntryPath(event.target.value)} placeholder={creatingEntry === "folder" ? "src/components" : "src/components/App.tsx"} /><button type="submit" disabled={!entryPath.trim()}>Create</button><button type="button" onClick={() => setCreatingEntry(null)}>Cancel</button></div>
        </form>}
        {fileError && <div className="term-workspace-error" role="alert">{fileError}</div>}
        <div className="term-workspace-body">
          <div className="term-file-tree" aria-label="Workspace files">
            {loadingFiles ? <div className="term-file-tree-empty">Loading files...</div> : <WorkspaceTree
              nodes={workspaceTree}
              expandedFolders={expandedFolders}
              activeFilePath={activeFilePath}
              onToggle={toggleWorkspaceFolder}
              onSelect={selectWorkspaceFile}
            />}
          </div>
          <div className="term-file-editor">
            {activeFile ? <>
              <div className="term-file-editor-head"><span title={activeFile.path}>{activeFile.path}</span><button type="button" onClick={() => void saveWorkspaceFile()} disabled={savingFile}><Save size={12} /> {savingFile ? "Saving..." : "Save"}</button></div>
              <textarea aria-label={`Edit ${activeFile.path}`} value={draftFileContent} onChange={event => setDraftFileContent(event.target.value)} spellCheck={false} />
              <div className="term-file-context-hint">This selected file is included in your next chat message.</div>
            </> : <div className="term-file-editor-empty">Select a file to view or edit it.</div>}
          </div>
        </div>
      </div>}
      <div className="term-palette-bottom">{palette === "commands" ? <><span><kbd>↑↓</kbd> navigate</span><span><kbd>↵</kbd> select</span><span><kbd>esc</kbd> close</span></> : <span><kbd>esc</kbd> close</span>}</div>
    </section></div>}
    {toast && <div className="term-toast">{toast}</div>}
  </div>;
}
