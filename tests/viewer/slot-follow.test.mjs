import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const HERDR_STUB = [
  "export const host = {",
  '  activeSpace: "space-a",',
  "  previewHidden: true,",
  "  shared: new Map(),",
  "  runs: [],",
  "};",
  "export const spaces = () => [",
  '  { id: "space-a", active: host.activeSpace === "space-a", tabs: [] },',
  '  { id: "space-b", active: host.activeSpace === "space-b", tabs: [] },',
  '  { id: "space-c", active: host.activeSpace === "space-c", tabs: [] },',
  "];",
  "export const layout = () => ({",
  '  id: "root",',
  '  children: [{ id: "preview", hidden: host.previewHidden }],',
  "});",
  "export const panes = () => [];",
  "export const focused = () => ({ tab: null, pane: null, terminal: null });",
  "export const shared = (key) => host.shared.get(key);",
  "export const setShared = (key, value) => {",
  "  host.shared.set(key, value);",
  "};",
  "export const run = (cmd, args) => {",
  "  host.runs.push({ cmd, args });",
  '  if (cmd === "layout.show" && args?.id === "preview") host.previewHidden = false;',
  '  if (cmd === "layout.hide" && args?.id === "preview") host.previewHidden = true;',
  "};",
  'export const theme = () => ({ background: "#111111", foreground: "#eeeeee", border: "#333333", accent: "#0088ff", dim: "#888888" });',
  'export const settings = () => ({ zoom: 1, font_family: "mono", font_size: 14 });',
  'export const window = () => ({ active: true, platform: "windows" });',
  'export const appHome = () => "";',
  "export const readTextFile = async () => null;",
  "export const watchFolder = () => ({ cancel() {} });",
  "export const checking = () => false;",
  'export const exec = async () => ({ code: 0, stdout: "", stderr: "" });',
  "export const notify = () => {};",
  'export const openOverlay = () => "ov1";',
  "export const closeOverlay = () => {};",
].join("\n");

const GPUI_KIT_STUB = [
  "const chain = () => new Proxy(() => chain(), { get: () => () => chain() });",
  "export const div = chain;",
  "export const image = chain;",
  "export const svg = chain;",
  "export class View {}",
].join("\n");

const GPUI_BASE_STUB = [
  "const chain = () => new Proxy(() => chain(), { get: () => () => chain() });",
  "export const h_flex = chain;",
  "export const v_flex = chain;",
  "export const Editor = { new: chain };",
  "export const Popover = chain;",
  "export const TextView = chain;",
].join("\n");

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "herdr") return { url: "slot-follow:herdr", shortCircuit: true };
    if (specifier === "gpui-kit") return { url: "slot-follow:gpui-kit", shortCircuit: true };
    if (specifier === "gpui-base") return { url: "slot-follow:gpui-base", shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "slot-follow:herdr") return { format: "module", source: HERDR_STUB, shortCircuit: true };
    if (url === "slot-follow:gpui-kit") return { format: "module", source: GPUI_KIT_STUB, shortCircuit: true };
    if (url === "slot-follow:gpui-base") return { format: "module", source: GPUI_BASE_STUB, shortCircuit: true };
    return next(url, context);
  },
});

const { host, shared, setShared, run } = await import("herdr");
const { viewerMethods } = await import("../../mods/awsome-viewer/views/viewer.js");
const { openMethods } = await import("../../mods/awsome-viewer/actions/open.js");
const { viewerChromeMethods } = await import("../../mods/awsome-viewer/views/viewer-chrome.js");

function resetHost(activeSpace = "space-a") {
  host.activeSpace = activeSpace;
  host.previewHidden = true;
  host.shared.clear();
  host.runs = [];
}

function makeSlotViewer(overrides = {}) {
  return Object.assign(
    {
      slot: true,
      viewerId: "slot",
      startedAt: Date.now() - 20000,
      closed: false,
      file: null,
      cacheSweepNeeded: () => false,
      answerWaiting: () => false,
      clickWaiting: () => false,
      gotoWaiting: () => false,
      isActive: () => false,
      editorShown: () => false,
      dirty: () => false,
      syncStatus: () => {},
      publishHead: () => {},
      readFile: () => {},
      readHunks: () => {},
      syncFileWatch: () => {},
      resetAiEdit: () => {},
      stashSlotDraft: () => {},
    },
    openMethods,
    viewerChromeMethods,
    viewerMethods,
    overrides,
  );
}

async function flushRender(view) {
  let dirty = true;
  let steps = 0;
  const pending = [];
  const cx = {
    notify() {
      dirty = true;
    },
    timer: {
      after() {
        return { cancel() {} };
      },
    },
    spawn(fn) {
      const task = Promise.resolve().then(() => fn(cx));
      pending.push(task);
      return task;
    },
  };
  while (dirty && steps < 20) {
    dirty = false;
    steps += 1;
    if (!host.previewHidden) view.follow(cx);
    while (pending.length) {
      const batch = pending.splice(0);
      await Promise.all(batch);
    }
  }
}

function previewClick(space, filePath, n) {
  setShared("awsome-viewer.requests", {
    "awsome-filetree": {
      kind: "preview",
      space,
      file: { path: filePath, root: "/repo", on: null },
      n,
    },
  });
  run("layout.show", { id: "preview" });
}

test("first preview click after closing in one space and switching to another stays open", async () => {
  resetHost("space-a");
  const view = makeSlotViewer();

  previewClick("space-a", "/repo/a.js", 100);
  await flushRender(view);
  assert.equal(host.previewHidden, false);
  assert.equal(view.file?.path, "/repo/a.js");

  view.closeSlot();
  await flushRender(view);
  assert.equal(host.previewHidden, true);

  host.activeSpace = "space-b";
  await flushRender(view);

  host.runs = [];
  previewClick("space-b", "/repo/b.js", 200);
  await flushRender(view);

  assert.equal(host.previewHidden, false);
  assert.equal(view.file?.path, "/repo/b.js");
  assert.deepEqual(
    host.runs.map((r) => r.cmd),
    ["layout.show"],
  );
});

test("first preview click in another space after startup with persisted slot stays open", async () => {
  resetHost("space-b");
  host.shared.set("awsome-viewer.slot", {
    space: "space-a",
    file: { path: "/repo/a.js", root: "/repo", on: null },
    n: 50,
    bySpace: {
      "space-a": { open: true, file: { path: "/repo/a.js", root: "/repo", on: null }, goto: null, silentDraft: false },
    },
  });
  const view = makeSlotViewer();

  previewClick("space-b", "/repo/b.js", 200);
  await flushRender(view);

  assert.equal(host.previewHidden, false);
  assert.equal(view.file?.path, "/repo/b.js");
  assert.deepEqual(
    host.runs.map((r) => r.cmd),
    ["layout.show"],
  );
});

test("first preview click after switching across multiple hidden spaces stays open", async () => {
  resetHost("space-a");
  const view = makeSlotViewer();

  previewClick("space-a", "/repo/a.js", 100);
  await flushRender(view);
  assert.equal(host.previewHidden, false);

  host.activeSpace = "space-b";
  await flushRender(view);
  assert.equal(host.previewHidden, true);

  host.activeSpace = "space-c";
  await flushRender(view);

  host.runs = [];
  previewClick("space-c", "/repo/c.js", 300);
  await flushRender(view);

  assert.equal(host.previewHidden, false);
  assert.equal(view.file?.path, "/repo/c.js");
  assert.deepEqual(
    host.runs.map((r) => r.cmd),
    ["layout.show"],
  );
});

test("preview click from another space stashes dirty edits from previous space before opening", async () => {
  resetHost("space-a");
  let dirtyState = false;
  let stashed = 0;
  let askedToLetGo = 0;
  const view = makeSlotViewer({
    dirty: () => dirtyState,
    stashSlotDraft() {
      stashed += 1;
      dirtyState = false;
    },
    askToLetGo() {
      askedToLetGo += 1;
    },
  });

  previewClick("space-a", "/repo/a.js", 100);
  await flushRender(view);
  dirtyState = true;

  host.activeSpace = "space-b";
  host.runs = [];
  previewClick("space-b", "/repo/b.js", 200);
  await flushRender(view);

  assert.equal(stashed, 1);
  assert.equal(askedToLetGo, 0);
  assert.equal(host.previewHidden, false);
  assert.equal(view.file?.path, "/repo/b.js");
  assert.equal(shared("awsome-viewer.slot")?.bySpace?.["space-a"]?.silentDraft, true);
});
