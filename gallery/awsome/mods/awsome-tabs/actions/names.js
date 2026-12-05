import { spaces, panes, run, shared, setShared, home, checking } from "herdr";

export const NAMES_KEY = "awsome-tabs.names";

const RETRY_MS = 2000;

const FORGET_MS = 10000;

const MAX_LENGTH = 80;

function nextNameWake(records, now) {
  let wait = null;
  const soon = (ms) => {
    wait = wait === null ? ms : Math.min(wait, ms);
  };
  for (const record of Object.values(records)) {
    if (record.pending !== undefined) soon(RETRY_MS - (now - record.at));
    if (record.gone !== undefined) soon(FORGET_MS - (now - record.gone));
  }
  return wait;
}

export function cleanName(text) {
  if (typeof text !== "string") return null;
  const name = text.replace(/\s+/g, " ").trim();
  if (!name) return null;
  return name.length > MAX_LENGTH ? `${name.slice(0, MAX_LENGTH - 1).trimEnd()}…` : name;
}

function titleText(title, pane) {
  const text = String(title ?? "")
    .replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}~/]+/u, "")
    .replace(/^\[ [!.] \] /, "")
    .trim();
  if (!text || text === pane?.terminal || text.includes("@") || text.toLowerCase() === pane?.program?.key) return null;

  if (/^[~/]|^[A-Za-z]:\\/.test(text)) return null;
  return cleanName(text);
}

const cleanPath = (path) => (typeof path === "string" ? path.replace(/\/+$/, "") : null);

const homeFolder = () => cleanPath(home());

export function folderName(cwd, homePath = homeFolder()) {
  if (!cwd) return null;
  const path = cleanPath(cwd);
  if (!path) return "/";
  if (homePath && path === homePath) return "~";
  return path.slice(path.lastIndexOf("/") + 1);
}

function onlyFolder(title, cwd, folder) {
  if (!folder) return false;
  if (title === folder || title === cleanPath(cwd)) return true;
  const marked = /^(.{1,3}) [-–—|:] (.+)$/u.exec(title);
  return Boolean(marked && marked[2] === folder);
}

function paneName(pane, homePath) {
  const program = pane.program;
  if (!program) return null;
  const folder = folderName(pane.cwd, homePath);
  if (program.shell) return { name: folder, rank: 1 };
  const name = cleanName(program.name);
  if (!program.agent) return { name, rank: 2 };
  const title = titleText(pane.title, pane);
  const topic = title && !onlyFolder(title, pane.cwd, folder);
  return { name: topic ? title : name, rank: 3 };
}

function tabWants(tabPanes, homePath) {
  let best = null;
  const known = new Set();
  for (const pane of tabPanes) {
    const named = paneName(pane, homePath);
    if (!named) continue;
    const names = [named.name, titleText(pane.title, pane), cleanName(pane.program.name)];
    for (const name of [...names, folderName(pane.cwd, homePath)]) if (name) known.add(name);
    if (named.name && named.rank > (best?.rank ?? 0)) best = named;
  }
  return { name: best?.name ?? null, known };
}

export function planNames(allSpaces, allPanes, records, now, homePath = homeFolder()) {
  const tabs = allSpaces.flatMap((space) => space.tabs);

  if (!tabs.length) return { renames: [], records };
  const byTab = new Map();
  for (const pane of allPanes) {
    if (!byTab.has(pane.tab)) byTab.set(pane.tab, []);
    byTab.get(pane.tab).push(pane);
  }
  const renames = [];
  const next = {};
  for (const tab of tabs) {
    const wants = tabWants(byTab.get(tab.id) ?? [], homePath);
    const current = tab.named ? cleanName(tab.name) : null;
    let record = records[tab.id];
    if (record?.gone !== undefined) record = withoutKeys(record, ["gone"]);
    if (record?.pending !== undefined) {
      const before = record.auto ?? null;
      if (current === record.pending) record = { auto: record.pending };
      else if (now - record.at < RETRY_MS) {
        next[tab.id] = record;
        continue;
      } else if (current === before) record = before === null ? undefined : { auto: before };
      else record = current === null ? undefined : { manual: true };
    }
    if (!tab.named) record = undefined;
    else if (!record) {
      if (wants.known.size) record = wants.known.has(current) ? { auto: current } : { manual: true };
    } else if (record.auto !== undefined && current !== record.auto) record = { manual: true };
    if (record?.manual) {
      next[tab.id] = record;
      continue;
    }
    if (wants.name && wants.name !== current) {
      renames.push({ id: tab.id, name: wants.name });
      record = { ...(record?.auto !== undefined ? { auto: record.auto } : {}), pending: wants.name, at: now };
    }
    if (record) next[tab.id] = record;
  }
  const open = new Set(tabs.map((tab) => tab.id));
  for (const [id, record] of Object.entries(records)) {
    if (open.has(id)) continue;
    const gone = record.gone ?? now;
    if (now - gone < FORGET_MS) next[id] = { ...record, gone };
  }
  return { renames, records: next };
}

function withoutKeys(record, keys) {
  const copy = { ...record };
  for (const key of keys) delete copy[key];
  return copy;
}

function sameRecords(a, b) {
  if (a === b) return true;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (const k of keys) {
    const x = a[k];
    const y = b[k];
    if (x === y) continue;
    if (!x || !y || x.auto !== y.auto || x.manual !== y.manual || x.pending !== y.pending || x.at !== y.at || x.gone !== y.gone) return false;
  }
  return true;
}

export const nameMethods = {
  nameTabs(cx) {
    if (checking() || !this.settingsReady || !this.settings.tabs.auto_name) return;
    const now = Date.now();
    const saved = shared(NAMES_KEY) ?? {};
    const { renames, records } = planNames(spaces(), panes(), saved, now);
    const changed = !sameRecords(records, saved);
    if (renames.length || changed) this.later(cx, () => this.applyNames(), "namesPending");
    const wait = nextNameWake(records, now);
    if (wait !== null && !this.namesWatch) {
      this.namesWatch = true;
      cx.timer.after(Math.max(0, wait), (cx) => {
        this.namesWatch = false;
        cx.notify();
      });
    }
  },

  applyNames() {
    const saved = shared(NAMES_KEY) ?? {};
    const { renames, records } = planNames(spaces(), panes(), saved, Date.now());
    for (const { id, name } of renames) {
      try {
        run("tab.rename", { id, name });
      } catch (error) {
        console.warn(`awsome-tabs: couldn't name a tab: ${error.message ?? error}`);
      }
    }
    if (!sameRecords(records, saved)) setShared(NAMES_KEY, records);
  },
};
