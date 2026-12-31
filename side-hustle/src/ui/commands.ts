export const commands = [
  { id: "new", title: "New session", description: "Start a fresh conversation", slash: "/new", shortcut: "Alt+1", code: "Digit1", icon: "+" },
  { id: "model", title: "Switch model", description: "Choose a connected AI model", slash: "/model", shortcut: "Alt+2", code: "Digit2", icon: "◇" },
  { id: "settings", title: "Settings", description: "Provider configuration and usage", slash: "/settings", shortcut: "Alt+3", code: "Digit3", icon: "⚙" },
  { id: "history", title: "History", description: "Find and reopen previous chats", slash: "/history", shortcut: "Alt+4", code: "Digit4", icon: "◷" },
  { id: "workspace", title: "Workspace", description: "Browse and edit workspace files", slash: "/workspace", shortcut: "Alt+5", code: "Digit5", icon: "▱" },
  { id: "tools", title: "Tools", description: "Advanced companion and speech settings", slash: "/tools", shortcut: "Alt+6", code: "Digit6", icon: "⌘" },
  { id: "help", title: "Help", description: "View commands and keyboard shortcuts", slash: "/help", shortcut: "Alt+7", code: "Digit7", icon: "?" },
] as const;

export type CommandId = typeof commands[number]["id"];
export type AppCommand = typeof commands[number];
export const isSlashInput = (input: string) => /^\/[a-z-]*$/i.test(input.trim());
export function slashMatches(input: string): AppCommand[] {
  if (!isSlashInput(input)) return [];
  return commands.filter(c => c.slash.startsWith(input.trim().toLowerCase()));
}
export function filterCommands(query: string): AppCommand[] {
  const normalized = query.trim().toLowerCase();
  return commands.filter(c => [c.title,c.description,c.slash,c.shortcut].some(v=>v.toLowerCase().includes(normalized)));
}
export function shortcutCommand(key: Pick<KeyboardEvent,"altKey"|"ctrlKey"|"metaKey"|"shiftKey"|"code">): AppCommand | undefined {
  return key.altKey && !key.ctrlKey && !key.metaKey && !key.shiftKey ? commands.find(c=>c.code===key.code) : undefined;
}

/** Help entries describe the actual interaction paths; slash and Alt commands use commands above. */
export const helpSections = [
  { title: "Chat & commands", rows: [
    { action: "Open command menu", keys: "Ctrl+K / ⌘+K" },
    { action: "Show slash commands", keys: "/" },
    { action: "Navigate command suggestions", keys: "↑ / ↓" },
    { action: "Complete highlighted slash command", keys: "Tab" },
    { action: "Send message / run selected command", keys: "Enter" },
    { action: "Insert a new line", keys: "Shift+Enter" },
    { action: "Close menu / dismiss slash suggestions", keys: "Esc" },
  ] },
  { title: "Conversation", rows: [
    { action: "Rename conversation", keys: "Double-click title" },
    { action: "Rename focused title", keys: "F2" },
    { action: "Save new title", keys: "Enter" },
    { action: "Cancel rename", keys: "Esc" },
    { action: "Interrupt AI response", keys: "Esc" },
    { action: "Stop / unload local Ollama model¹", keys: "Esc Esc" },
    { action: "Return to newest message", keys: "Click Latest" },
    { action: "Copy message or code block", keys: "Click Copy" },
    { action: "Attach files / folders", keys: "+ / folder icon / drag & drop" },
    { action: "Read public links or search", keys: "Paste link / ask to search, then Send" },
    { action: "Voice dictation / conversation", keys: "Mic / waveform button" },
  ] },
  { title: "Workspace explorer", rows: [
    { action: "Select file / folder", keys: "Left click" },
    { action: "Open context menu", keys: "Right click / Shift+F10" },
    { action: "Rename focused file / folder", keys: "Double click / F2" },
    { action: "Expand / collapse focused folder", keys: "→ / ←" },
    { action: "Copy / cut / paste selected item", keys: "Ctrl+C / X / V" },
    { action: "Delete focused item", keys: "Delete" },
    { action: "Save editor file (also autosaves)", keys: "Ctrl+S / ⌘+S" },
    { action: "Confirm new file, folder or rename", keys: "Enter" },
    { action: "Cancel inline name / close workspace", keys: "Esc" },
    { action: "Move or import files", keys: "Drag & drop" },
  ] },
] as const;
