export const commands = [
  { id: "new", title: "New session", description: "Start a fresh conversation", slash: "/new", shortcut: "Alt+1", code: "Digit1", icon: "+" },
  { id: "model", title: "Switch model", description: "Choose a connected AI model", slash: "/model", shortcut: "Alt+2", code: "Digit2", icon: "◇" },
  { id: "settings", title: "Settings", description: "Provider configuration and usage", slash: "/settings", shortcut: "Alt+3", code: "Digit3", icon: "⚙" },
  { id: "history", title: "History", description: "Find and reopen previous chats", slash: "/history", shortcut: "Alt+4", code: "Digit4", icon: "◷" },
  { id: "workspace", title: "Workspace", description: "Browse and edit workspace files", slash: "/workspace", shortcut: "Alt+5", code: "Digit5", icon: "▱" },
  { id: "tools", title: "Tools", description: "Connect tools and attach sources", slash: "/tools", shortcut: "Alt+6", code: "Digit6", icon: "⌘" },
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
