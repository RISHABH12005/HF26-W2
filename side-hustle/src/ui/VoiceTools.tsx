import { useEffect, useRef, useState } from "react";

type Recognition = {
  lang: string;
  processLocally?: boolean;
  start(): void;
  abort(): void;
  onresult: (event: {results: ArrayLike<ArrayLike<{transcript: string}>>}) => void;
  onend: () => void;
  onerror: (event: {error: string}) => void;
};
type Engine = new () => Recognition;

export function VoiceTools({reply, insert}: {reply: string; insert: (text: string) => void}) {
  const [lang, setLang] = useState("hi-IN");
  const [remote, setRemote] = useState(false);
  const [mode, setMode] = useState<"idle"|"listen"|"read">("idle");
  const [status, setStatus] = useState("");
  const [draft, setDraft] = useState("");
  const mic = useRef<Recognition|null>(null);
  const speech = useRef<SpeechSynthesisUtterance|null>(null);
  function cancel() {
    const active = mic.current;
    mic.current = null;
    active?.abort();
    if (speech.current) {
      speech.current = null;
      window.speechSynthesis.cancel();
    }
  }
  useEffect(() => cancel, []);
  function listen() {
    const browser = window as Window & {SpeechRecognition?: Engine; webkitSpeechRecognition?: Engine};
    const EngineClass = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!EngineClass) return setStatus("Dictation is unavailable in this browser.");
    try {
      const rec = new EngineClass();
      if (!remote && !("processLocally" in rec)) return setStatus("On-device dictation unavailable. Use a compatible browser or allow online recognition.");
      if (!remote) rec.processLocally = true;
      rec.lang = lang;
      rec.onresult = e => {
        if (mic.current === rec) setDraft(e.results[0][0].transcript);
      };
      rec.onerror = e => {
        if (mic.current === rec) setStatus("Dictation failed (" + e.error + "). Check microphone access and language packs.");
      };
      rec.onend = () => {
        if (mic.current === rec) { mic.current = null; setMode("idle"); }
      };
      mic.current = rec;
      setStatus("");
      setMode("listen");
      rec.start();
    } catch {
      cancel(); setMode("idle"); setStatus("Cannot start microphone. Check browser permissions.");
    }
  }
  function read() {
    const synth = window.speechSynthesis;
    const voice = synth?.getVoices().find(v => v.localService && v.lang.split(/[-_]/)[0] === lang.slice(0,2));
    if (!voice) return setStatus("No local voice ready. Install a voice for this language or retry.");
    const line = new SpeechSynthesisUtterance(reply);
    line.voice = voice;
    line.lang = voice.lang;
    line.onend = line.onerror = (e: Event) => {
      if (speech.current !== line) return;
      speech.current = null;
      setMode("idle");
      if (e.type === "error") setStatus("Playback failed. Try a different voice language.");
    };
    setStatus("");
    speech.current = line;
    setMode("read");
    synth.speak(line);
  }
  return <div className="source-tool-card">
    <strong>Voice</strong>
    <label>Language<select value={lang} disabled={mode !== "idle"} onChange={e => {setLang(e.target.value); setStatus("");}}>
      <option value="hi-IN">हिन्दी</option><option value="en-IN">English</option>
    </select></label>
    <label><input type="checkbox" style={{width:"auto"}} checked={remote} disabled={mode !== "idle"}
      onChange={e => setRemote(e.target.checked)}/> Allow browser recognition that may send audio online</label>
    {mode === "idle" ? <>
      <button type="button" onClick={listen}>Dictate a message</button>
      <button type="button" onClick={read} disabled={!reply}>Read latest reply aloud</button>
    </> : <button type="button" onClick={() => {cancel(); setMode("idle");}}>{mode === "read" ? "Stop playback" : "Listening… Cancel"}</button>}
    {draft && <><label>Review transcript<textarea value={draft} onChange={e => setDraft(e.target.value)}/></label>
      <button type="button" disabled={mode !== "idle" || !draft.trim()} onClick={() => insert(draft.trim())}>Insert into chat draft</button></>}
    <small role="status">{status}</small>
  </div>;
}
