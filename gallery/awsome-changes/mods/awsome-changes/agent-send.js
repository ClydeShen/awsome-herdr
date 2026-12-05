export const PASTE_END = "\u001b[201~";

const LANGUAGE_BY_EXT = new Map([
  ["ts", "ts"],
  ["tsx", "tsx"],
  ["js", "js"],
  ["jsx", "jsx"],
  ["mjs", "js"],
  ["cjs", "js"],
  ["json", "json"],
  ["md", "md"],
  ["py", "py"],
  ["rs", "rs"],
  ["go", "go"],
  ["java", "java"],
  ["c", "c"],
  ["h", "c"],
  ["cpp", "cpp"],
  ["cs", "cs"],
  ["rb", "rb"],
  ["php", "php"],
  ["sh", "sh"],
  ["css", "css"],
  ["html", "html"],
  ["yml", "yaml"],
  ["yaml", "yaml"],
  ["toml", "toml"],
  ["sql", "sql"],
]);

export function stripPasteEnd(text) {
  return text.split(PASTE_END).join("");
}

export function languageTag(path) {
  const name = path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);
  const dot = name.lastIndexOf(".");
  if (dot < 0) return "";
  return LANGUAGE_BY_EXT.get(name.slice(dot + 1).toLowerCase()) ?? "";
}

export function fenceFor(code) {
  const runs = code.match(/`+/g) ?? [];
  const longest = runs.reduce((max, run) => Math.max(max, run.length), 0);
  return "`".repeat(Math.max(3, longest + 1));
}

export function pickAgent(agents, spaceId, preferredAddress) {
  const inSpace = agents.filter((a) => a.space === spaceId);
  if (inSpace.length === 0) return null;
  if (preferredAddress) {
    const preferred = inSpace.find((a) => a.address === preferredAddress);
    if (preferred) return preferred;
  }
  const focused = inSpace.find((a) => a.focused);
  if (focused) return focused;
  return inSpace.reduce((best, a) => (a.seq > best.seq ? a : best));
}

export function agentSendState(status, name) {
  if (!name) return { can: false, anyway: false, message: "No agent in this space", tone: "blocked" };
  if (status === "idle" || status === "done") return { can: true, anyway: false, message: null, tone: null };
  if (status === "working") {
    return { can: true, anyway: true, message: `${name} is working. It arrives as its next message.`, tone: "dim" };
  }
  if (status === "blocked") return { can: false, anyway: false, message: `${name} is waiting for you.`, tone: "blocked" };
  return { can: false, anyway: false, message: `${name} is not ready.`, tone: "blocked" };
}

export function parseSendResult(result, fallbackError = "Failed to send message") {
  if (result.code !== 0) {
    return { ok: false, started: false, error: (result.stderr || result.stdout || fallbackError).trim() };
  }
  let data;
  try {
    data = JSON.parse(result.stdout);
  } catch {
    return { ok: false, started: false, error: "Invalid response from hc send" };
  }
  if (!data || typeof data !== "object") {
    return { ok: false, started: false, error: "Invalid response from hc send" };
  }
  const started = Boolean(data.started);
  return { ok: started, started, error: started ? null : data.error || "Agent did not accept the message" };
}

export function agentLabel(agent) {
  return agent ? agent.pane_name || agent.program?.name || agent.title || "Agent" : null;
}

export function itemAt(y, sizes) {
  let top = 0;
  for (let i = 0; i < sizes.length; i++) {
    const h = sizes[i];
    if (y >= top && y < top + h) return { index: i, top };
    top += h;
  }
  return null;
}

export function nextIndex(current, count, delta) {
  if (count <= 0) return -1;
  if (current < 0 || current >= count) return delta >= 0 ? 0 : count - 1;
  return (((current + delta) % count) + count) % count;
}
