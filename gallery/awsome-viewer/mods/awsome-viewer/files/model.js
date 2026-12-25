export const MAX_CHARS = 400000;

export const EDITORS = [
  { name: "Zed", bundle: "dev.zed.Zed", exe: "Zed.exe", bins: ["zeditor", "zed"] },
  { name: "VS Code", bundle: "com.microsoft.VSCode", exe: "Code.exe", bins: ["code", "code-oss"] },
  { name: "Cursor", bundle: "com.todesktop.230313mzl4w4u92", exe: "Cursor.exe", bins: ["cursor"] },
  { name: "Windsurf", bundle: "com.exafunction.windsurf", exe: "Windsurf.exe", bins: ["windsurf"] },
  { name: "Sublime Text", bundle: "com.sublimetext.4", exe: "sublime_text.exe", bins: ["subl"] },

  { name: "Nova", bundle: "com.panic.Nova" },
];

const LANGUAGES = {
  ts: "js",
  tsx: "js",
  mts: "js",
  cts: "js",
  jsx: "js",
  mjs: "js",
  cjs: "js",
  toml: "yaml",
  jsonc: "json",
  svelte: "html",
  vue: "html",
};

export const baseName = (path) => path.split("/").pop();
export const parentOf = (path) => path.slice(0, path.lastIndexOf("/")) || "/";

const extOf = (path) => {
  const name = baseName(path);
  return name.includes(".") ? name.split(".").pop().toLowerCase() : "";
};
const IMAGES = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"]);
export const isImage = (path) => IMAGES.has(extOf(path));
export const isMarkdown = (path) => ["md", "markdown"].includes(extOf(path));

export function resolvePath(folder, link) {
  let rel = String(link ?? "").replace(/^file:\/\//, "");
  if (/^[a-z][a-z0-9+.-]*:/i.test(rel)) return null;
  rel = rel.replace(/[?#].*$/, "");
  try {
    rel = decodeURIComponent(rel);
  } catch {}
  if (!rel) return null;
  const parts = rel.startsWith("/") ? [""] : folder.split("/");
  for (const part of rel.split("/")) {
    if (part === "..") {
      if (parts.length > 1) parts.pop();
    } else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/") || "/";
}

const FENCE = /^(\s*)(`{3,}|~{3,})(.*)$/;

const FRONT_OPEN = /^\uFEFF?---\s*$/;
const FRONT_CLOSE = /^(---|\.\.\.)\s*$/;
const FRONT_FIRST = /^\s*(#|["']?[\w.-]+["']?\s*:(\s|$))/;
export function frontMatter(source) {
  if (!FRONT_OPEN.test(source[0]?.replace(/\r$/, "") ?? "")) return null;
  const lines = [];
  for (let i = 1; i < source.length; i++) {
    const line = source[i].replace(/\r$/, "");
    if (FRONT_CLOSE.test(line)) {
      const first = lines.find((l) => l.trim());
      return first === undefined || FRONT_FIRST.test(first) ? { end: i, text: lines.join("\n") } : null;
    }
    lines.push(line);
  }
  return null;
}

export const REFERENCE = /^ {0,3}\[([^\]]+)\]:\s*<?([^\s>]+)>?(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*$/;
const HEADING = /^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/;
const ALERT_START = /^ {0,3}>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i;
const QUOTE_LINE = /^ {0,3}> ?(.*)$/;
const DETAILS_OPEN = /^ {0,3}<details(\b[^>]*)?>\s*(.*)$/i;
const DETAILS_CLOSE = /<\/details>\s*$/i;
const SUMMARY_INLINE = /<summary[^>]*>([\s\S]*?)<\/summary>/i;
const TASK_LINE = /^( *)[-*+]\s+\[([ xX])\]\s+(.*)$/;
const FOOTNOTE_DEF = /^ {0,3}\[\^([^\]]+)\]:\s*(.*)$/;
const FOOTNOTE_REF = /\[\^([^\]]+)\]/g;
const LIST_ITEM = /^([*+-]|\d{1,9}[.)])\s+/;

export function headingAnchor(title) {
  return String(title)
    .replace(/<[^>]*>/g, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[`*~]/g, "")
    .replace(/(^|[^\p{L}\p{N}_])_+|_+(?![\p{L}\p{N}_])/gu, "$1")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

const attribute = (tag, name) =>
  new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i")
    .exec(tag)
    ?.slice(1)
    .find((v) => v != null);
const pixels = (value) => (/^\d+$/.test(value ?? "") ? Number(value) : undefined);

export function imageLine(line, refs, folder) {
  let rest = line.replace(/\r$/, "");
  const html = /^\s*</.test(rest);
  let bullet = false;
  const marker = LIST_ITEM.exec(rest);
  if (marker) {
    bullet = true;
    rest = rest.slice(marker[0].length);
  } else if (!html && /^\s/.test(rest)) return null;
  const items = [];
  let href = null;
  const source = (src) => {
    const link = String(src ?? "").trim();
    if (/^https?:\/\//i.test(link)) return { url: link };
    const path = resolvePath(folder, link);
    return path && isImage(path) ? { path } : null;
  };
  const MD = /!\[([^\]]*)\](?:\(\s*(?:<([^>]*)>|([^)\s]+))(?:\s+"[^"]*")?\s*\)|\[([^\]]*)\])/y;
  const LINK_END = /\](?:\(\s*(?:<([^>]*)>|([^)\s]+))(?:\s+"[^"]*")?\s*\)|\[([^\]]*)\])/y;
  let at = 0;
  const sticky = (pattern) => {
    pattern.lastIndex = at;
    const match = pattern.exec(rest);
    if (match) at = pattern.lastIndex;
    return match;
  };
  const markdownImage = () => {
    const m = sticky(MD);
    if (!m) return null;
    const src = m[4] != null ? refs.get((m[4] || m[1]).toLowerCase()) : (m[2] ?? m[3]);
    return { alt: m[1], ...source(src) };
  };
  while (at < rest.length) {
    if (sticky(/\s+/y)) continue;
    if (rest[at] === "[" && rest[at + 1] === "!") {
      at++;
      const item = markdownImage();
      const end = item && sticky(LINK_END);
      if (!end) return null;
      items.push({ ...item, href: end[3] != null ? (refs.get(end[3].toLowerCase()) ?? null) : (end[1] ?? end[2]) });
      continue;
    }
    if (rest[at] === "!") {
      const item = markdownImage();
      if (!item) return null;
      items.push({ ...item, href });
      continue;
    }
    if (!html && !bullet && rest[at] === "<") return null;
    const tag = sticky(/<[^>]*>/y);
    if (!tag) return null;
    const name = /^<\/?([a-z]+)/i.exec(tag[0])?.[1]?.toLowerCase();
    if (name === "img") {
      const src = source(attribute(tag[0], "src"));
      items.push({ alt: attribute(tag[0], "alt") ?? "", ...src, href, width: pixels(attribute(tag[0], "width")), height: pixels(attribute(tag[0], "height")) });
    } else if (name === "a") href = tag[0].startsWith("</") ? null : (attribute(tag[0], "href") ?? null);
    else if (!["p", "div", "span", "center", "picture", "source", "br"].includes(name)) return null;
  }

  if (!items.length || items.some((item) => !item.path && !item.url)) return null;
  return { bullet, items };
}

export function parseFrontmatterEntries(text) {
  const entries = [];
  let current = null;
  for (const raw of String(text ?? "").split("\n")) {
    const line = raw.replace(/\r$/, "");
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const top = /^([A-Za-z0-9_.-]+)\s*:\s*(.*)$/.exec(line);
    if (top) {
      let val = top[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      current = { key: top[1], values: val && val !== "|" && val !== ">" ? [val] : [] };
      entries.push(current);
      continue;
    }
    if (current && /^\s+/.test(line)) {
      const item = /^\s*-\s*(.+)$/.exec(line);
      current.values.push((item ? item[1] : line).trim());
    }
  }
  return entries.map((e) => ({ key: e.key, value: e.values.join(", ") })).filter((e) => e.key && e.value);
}

export function diffLineTone(line) {
  const s = String(line ?? "");
  if (s.startsWith("+++") || s.startsWith("---") || s.startsWith("diff ") || s.startsWith("index ")) return "muted";
  if (s.startsWith("@@")) return "accent";
  if (s.startsWith("+")) return "ansi2";
  if (s.startsWith("-")) return "ansi1";
  return null;
}

function scanDefinitions(source) {
  const refs = new Map();
  const definitions = [];
  const footnotes = new Map();
  const body = [];
  let fence = null;
  let activeFn = null;
  for (const line of source) {
    const opens = FENCE.exec(line);
    if (fence) {
      if (opens && opens[2][0] === fence[0] && opens[2].length >= fence.length && !opens[3].trim()) fence = null;
      body.push(line);
      continue;
    }
    if (opens) {
      activeFn = null;
      fence = opens[2];
      body.push(line);
      continue;
    }
    const fn = FOOTNOTE_DEF.exec(line);
    if (fn) {
      const id = fn[1].trim();
      activeFn = { id, lines: fn[2].trim() ? [fn[2].trim()] : [] };
      footnotes.set(id, activeFn);
      continue;
    }
    if (activeFn && /^(?: {2,}|\t)\S/.test(line)) {
      activeFn.lines.push(line.trim());
      continue;
    }
    activeFn = null;
    const ref = REFERENCE.exec(line);
    if (ref) {
      refs.set(ref[1].toLowerCase(), ref[2]);
      definitions.push(line);
    }
    body.push(line);
  }
  return { refs, definitions, footnotes, body };
}

function applyFootnotes(blocks, footnotes, appendix) {
  if (!footnotes.size) return blocks;
  const order = new Map();
  const items = [];
  const rewrite = (str, blockIndex) =>
    String(str ?? "").replace(FOOTNOTE_REF, (full, rawId) => {
      const id = rawId.trim();
      const def = footnotes.get(id);
      if (!def) return full;
      if (!order.has(id)) {
        const index = items.length + 1;
        order.set(id, index);
        items.push({ id, index, text: def.lines.join(" ") + appendix, backIndex: blockIndex });
      }
      return `[${order.get(id)}](#fn-${id})`;
    });
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.type === "text" || b.type === "alert" || b.type === "details") b.text = rewrite(b.text, i);
    else if (b.type === "tasks") {
      for (const item of b.items) item.text = rewrite(item.text, i);
    }
  }
  if (items.length) blocks.push({ type: "footnotes", items });
  return blocks;
}

export function markdownBlocks(text, folder) {
  const all = String(text ?? "").split("\n");
  const front = frontMatter(all);
  const source = front ? all.slice(front.end + 1) : all;
  const { refs, definitions, footnotes, body } = scanDefinitions(source);
  const appendix = definitions.length ? `\n\n${definitions.join("\n")}` : "";
  const seen = new Map();
  const blocks = front ? [{ type: "code", lang: "yaml", text: front.text }] : [];
  let lines = [];
  let anchor = null;
  const flush = () => {
    if (lines.some((line) => line.trim() && !REFERENCE.test(line))) {
      const block = { type: "text", text: lines.join("\n") + appendix };
      if (anchor) block.anchor = anchor;
      blocks.push(block);
    }
    lines = [];
    anchor = null;
  };
  let code = null;
  let alert = null;
  let details = null;
  const flushAlert = () => {
    if (!alert) return;
    const text = alert.lines.join("\n").trim();
    if (text) blocks.push({ type: "alert", kind: alert.kind, text: text + appendix });
    alert = null;
  };
  const flushDetails = () => {
    if (!details) return;
    const raw = details.lines.join("\n");
    const sumMatch = SUMMARY_INLINE.exec(raw);
    const summary = sumMatch ? sumMatch[1].replace(/<[^>]+>/g, "").trim() || "Details" : "Details";
    const bodyText = (sumMatch ? raw.replace(SUMMARY_INLINE, "") : raw).trim();
    blocks.push({ type: "details", summary, open: details.open, text: bodyText ? bodyText + appendix : "" });
    details = null;
  };
  for (const line of body) {
    if (code) {
      const closes = FENCE.exec(line);
      if (closes && closes[2][0] === code.fence[0] && closes[2].length >= code.fence.length && !closes[3].trim()) {
        blocks.push({ type: "code", lang: code.lang, text: code.lines.join("\n") });
        code = null;
      } else code.lines.push(line.replace(/\r$/, "").replace(new RegExp(`^ {0,${code.indent}}`), ""));
      continue;
    }
    if (details) {
      if (DETAILS_CLOSE.test(line)) {
        const before = line.replace(DETAILS_CLOSE, "");
        if (before.trim()) details.lines.push(before);
        flushDetails();
      } else {
        details.lines.push(line);
      }
      continue;
    }
    if (alert) {
      const q = QUOTE_LINE.exec(line);
      if (q) {
        alert.lines.push(q[1]);
        continue;
      }
      flushAlert();
    }
    const opens = FENCE.exec(line);
    if (opens && !(opens[2][0] === "`" && opens[3].includes("`"))) {
      flush();
      code = { fence: opens[2], indent: opens[1].length, lang: opens[3].trim().split(/[\s{,]/)[0], lines: [] };
      continue;
    }
    const detOpen = DETAILS_OPEN.exec(line);
    if (detOpen) {
      flush();
      const attrs = detOpen[1] ?? "";
      const rest = detOpen[2] ?? "";
      details = { open: /\bopen\b/i.test(attrs), lines: [] };
      if (DETAILS_CLOSE.test(rest)) {
        const before = rest.replace(DETAILS_CLOSE, "");
        if (before.trim()) details.lines.push(before);
        flushDetails();
      } else if (rest.trim()) {
        details.lines.push(rest);
      }
      continue;
    }
    const alertOpen = ALERT_START.exec(line);
    if (alertOpen) {
      flush();
      alert = { kind: alertOpen[1].toLowerCase(), lines: [] };
      continue;
    }
    const task = TASK_LINE.exec(line);
    if (task) {
      flush();
      const item = { indent: Math.floor(task[1].length / 2), checked: task[2].toLowerCase() === "x", text: task[3] + appendix };
      const last = blocks.at(-1);
      if (last?.type === "tasks") last.items.push(item);
      else blocks.push({ type: "tasks", items: [item] });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      const base = headingAnchor(heading[2]);
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      anchor = n ? `${base}-${n}` : base;
    }
    const row = !heading && imageLine(line, refs, folder);
    if (row) {
      flush();
      const last = blocks.at(-1);
      if (last?.type === "images") last.rows.push(row);
      else blocks.push({ type: "images", rows: [row] });
      continue;
    }
    lines.push(line);
  }
  if (code) blocks.push({ type: "code", lang: code.lang, text: code.lines.join("\n") });
  flushDetails();
  flushAlert();
  flush();

  const mapped = blocks.map((block) => {
    const only =
      block.type === "images" && block.rows.length === 1 && block.rows[0].items.length === 1 && !block.rows[0].bullet ? block.rows[0].items[0] : null;
    return only && !only.href && !only.width && !only.height
      ? { type: "image", alt: only.alt, ...(only.path ? { path: only.path } : { url: only.url }) }
      : block;
  });
  return applyFootnotes(mapped, footnotes, appendix);
}

export function languageOf(path) {
  const name = baseName(path);
  const ext = name.includes(".") ? name.split(".").pop() : "txt";
  return LANGUAGES[ext] ?? ext;
}

export function parseHunks(diff) {
  const hunks = [];
  let current = null;
  for (const text of diff.split("\n")) {
    const header = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(text);
    if (header) {
      const [, oldStart, removed, start, added] = header;
      const gone = removed === undefined ? 1 : Number(removed);
      const fresh = added === undefined ? 1 : Number(added);
      current = {
        line: fresh ? Number(start) - 1 : Number(start),
        count: fresh,
        kind: !fresh ? "removed" : gone ? "changed" : "added",
        oldStart: Number(oldStart),
        old: [],
      };
      hunks.push(current);
    } else if (current && text.startsWith("-")) current.old.push(text.slice(1));
  }
  return hunks;
}

export function expandTabs(line) {
  let column = 0;
  let out = "";
  for (const char of line.replace(/\r$/, "")) {
    if (char === "\t") {
      const spaces = 4 - (column % 4);
      out += " ".repeat(spaces);
      column += spaces;
    } else {
      out += char;
      column++;
    }
  }
  return out;
}
const cleanLine = expandTabs;
export const fileLinesOf = (text) => text.split("\n").map(cleanLine);

export function buildRows(lines, hunks, open) {
  const covering = new Map();
  const startingAt = new Map();
  const removedAt = new Map();
  for (const hunk of hunks) {
    if (hunk.kind === "removed") removedAt.set(Math.min(hunk.line, lines.length), hunk);
    else {
      startingAt.set(hunk.line, hunk);
      for (let i = hunk.line; i < Math.min(hunk.line + (hunk.count ?? lines.length), lines.length); i++) covering.set(i, hunk);
    }
  }
  const rows = [];
  const oldRows = (hunk) =>
    hunk.old.forEach((text, n) =>
      rows.push({
        key: `old-${hunk.oldStart + n}`,
        type: "old",
        number: hunk.oldStart + n,
        text: cleanLine(text),
        hunk,
      }),
    );
  for (let i = 0; i <= lines.length; i++) {
    const removal = removedAt.get(i);
    if (removal) {
      if (open.has(hunkKey(removal))) oldRows(removal);
      else rows.push({ key: `removed-${i}`, type: "removed", hunk: removal });
    }
    const starting = startingAt.get(i);
    if (starting && open.has(hunkKey(starting))) oldRows(starting);
    if (i < lines.length) rows.push({ key: `line-${i}`, type: "line", number: i + 1, text: lines[i], hunk: covering.get(i) });
  }
  return rows;
}

export const hunkKey = (hunk) => `${hunk.kind}-${hunk.oldStart}`;

export function viewable(text) {
  if (text === null) return { problem: "This file is no longer available." };
  if (text.includes("\0")) return { problem: "This is a binary file, so there's no text to show." };
  return text.length > MAX_CHARS ? { text: `${text.slice(0, MAX_CHARS)}\n… (file truncated)`, truncated: true } : { text };
}

const BOM = String.fromCharCode(0xfeff);
export function splitText(raw) {
  const bom = raw.startsWith(BOM);
  const body = bom ? raw.slice(1) : raw;
  const eol = body.includes("\r\n") ? "\r\n" : "\n";
  return { text: eol === "\r\n" ? body.replace(/\r\n/g, "\n") : body, eol, bom };
}

export function joinText(text, eol, bom) {
  return (bom ? BOM : "") + (eol === "\r\n" ? text.replace(/\n/g, "\r\n") : text);
}
