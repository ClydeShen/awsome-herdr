// Gallery data: one concept line per mod (10 words or fewer), the still it shows, and its zone in the layout.
export interface Mod {
  id: string;
  line: string;
  shot: string;
  pos: string;
  zone: string;
  strip?: boolean;
  icon: string;
}

export const mods: Mod[] = [
  {
    id: "sidebar",
    line: "Group spaces and keep your agents in view.",
    shot: "sidebar",
    pos: "left top",
    zone: "sidebar",
    icon: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16M5.5 8.5h.01M5.5 12h.01"/>',
  },
  {
    id: "tabs",
    line: "Draggable tabs, with Files and Git toggles.",
    shot: "tabs-card",
    pos: "left top",
    zone: "top",
    icon: '<path d="M3 9h18M3 9V7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v0"/><rect x="3" y="9" width="18" height="10" rx="2"/>',
  },
  {
    id: "filetree",
    line: "A file tree that shows what changed.",
    shot: "filetree",
    pos: "left top",
    zone: "panel",
    icon: '<path d="M4 5h6l2 2h8v12H4z"/><path d="M4 11h16"/>',
  },
  {
    id: "icons",
    line: "File and UI icons shared by every mod.",
    shot: "icons",
    pos: "left top",
    zone: "panel",
    icon: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  },
  {
    id: "viewer",
    line: "Read and preview files beside your terminals.",
    shot: "viewer",
    pos: "left top",
    zone: "preview",
    icon: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13l-2 2 2 2M15 13l2 2-2 2"/>',
  },
  {
    id: "changes",
    line: "Review agent edits like a pull request.",
    shot: "changes",
    pos: "left top",
    zone: "panel",
    icon: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="12" r="2.5"/><path d="M6 8.5v7M8.5 6H13a3 3 0 0 1 3 3v.5"/>',
  },
  {
    id: "statusline",
    line: "Quotas, worktrees and ports in one bottom bar.",
    shot: "statusline-card",
    pos: "center",
    zone: "bottom",
    strip: true,
    icon: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 15h18M7 17.5h.01M11 17.5h4"/>',
  },
  {
    id: "menu",
    line: "One + menu to start terminals and agents.",
    shot: "menu",
    pos: "50% 30%",
    zone: "top",
    icon: '<path d="M12 5v14M5 12h14"/><rect x="3" y="3" width="18" height="18" rx="4"/>',
  },
  {
    id: "config",
    line: "One settings dialog for every mod.",
    shot: "config-dialog",
    pos: "center",
    zone: "",
    icon: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>',
  },
];

export const repo = "https://github.com/ClydeShen/awsome-herdr";
export const agentPrompt = `Install https://github.com/ClydeShen/awsome-herdr.git into my Herdr setup:
1. Check prerequisites: confirm ~/.config/herdr-app (or $HERDR_APP_HOME) exists, and verify git and python3 are available (on Windows, use Git Bash).
2. Clone the repo and run ./install.sh.
3. Verify \`herdr-app status\` reports no errors and confirm the \`awsome\` layout is active (or tell me to switch with Ctrl+Shift+L / Cmd+Shift+L).
4. Summarize what was installed and where backups were saved.`;
