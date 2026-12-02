import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const STUB_SOURCE = [
  "export const herdrMock = {",
  '  appHome: () => "",',
  "  readTextFile: async () => null,",
  "  watchFolder: () => ({ cancel() {} }),",
  "  checking: () => false,",
  "  window: () => ({ active: true }),",
  "};",
  "export const appHome = () => herdrMock.appHome();",
  "export const readTextFile = (path) => herdrMock.readTextFile(path);",
  "export const watchFolder = (path) => herdrMock.watchFolder(path);",
  "export const checking = () => herdrMock.checking();",
  "export const window = () => herdrMock.window();",
].join("\n");

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "herdr") return { url: "herdr:stub", shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "herdr:stub") return { format: "module", source: STUB_SOURCE, shortCircuit: true };
    return next(url, context);
  },
});

const { herdrMock } = await import("herdr");
const { followFileIcons, stopFileIcons } = await import("../../mods/awsome-viewer/files/file-icons.js");

function makePendingWatch() {
  let settle;
  let cancelled = false;
  const promise = new Promise((resolve) => {
    settle = resolve;
  });
  promise.cancel = () => {
    cancelled = true;
    settle();
  };
  return { promise, isCancelled: () => cancelled };
}

function makeCx(tasks) {
  return {
    notify() {},
    timer: { after: (_ms, done) => done() },
    spawn(fn) {
      const task = fn(this);
      tasks.push(task);
      return task;
    },
  };
}

test("stopFileIcons sets fileIconStopped, cancels watch, and leaves view.closed untouched", () => {
  const closed = new Set(["tab-a"]);
  let cancelled = 0;
  const view = {
    closed,
    fileIconWatch: {
      cancel() {
        cancelled += 1;
      },
    },
  };

  stopFileIcons(view);

  assert.equal(view.fileIconStopped, true);
  assert.equal(view.fileIconWatch, null);
  assert.equal(cancelled, 1);
  assert.equal(view.closed, closed);
  assert.deepEqual([...view.closed], ["tab-a"]);
});

test("followFileIcons resets fileIconStopped and exits watch loop on stopFileIcons without touching view.closed", async () => {
  const closed = new Set(["tab-b"]);
  const view = { closed, fileIconStopped: true, fileIconTable: {} };
  const watches = [];
  const tasks = [];

  herdrMock.checking = () => false;
  herdrMock.readTextFile = async () => null;
  herdrMock.watchFolder = () => {
    const watch = makePendingWatch();
    watches.push(watch);
    return watch.promise;
  };

  followFileIcons(view, makeCx(tasks));
  assert.equal(view.fileIconStopped, false);

  await Promise.resolve();
  await Promise.resolve();
  assert.equal(watches.length, 1);
  assert.ok(view.fileIconWatch);

  stopFileIcons(view);
  await Promise.all(tasks);

  assert.equal(watches.length, 1);
  assert.equal(watches[0].isCancelled(), true);
  assert.equal(view.fileIconStopped, true);
  assert.equal(view.fileIconWatch, null);
  assert.equal(view.closed, closed);
  assert.deepEqual([...view.closed], ["tab-b"]);
});

test("followFileIcons stops before starting watchFolder if stopFileIcons runs during initial load", async () => {
  const closed = new Set(["tab-c"]);
  const view = { closed };
  const tasks = [];
  let resolveRead;
  let watchCalls = 0;

  herdrMock.checking = () => false;
  herdrMock.readTextFile = () =>
    new Promise((resolve) => {
      resolveRead = resolve;
    });
  herdrMock.watchFolder = () => {
    watchCalls += 1;
    return makePendingWatch().promise;
  };

  followFileIcons(view, makeCx(tasks));
  assert.equal(view.fileIconStopped, false);

  stopFileIcons(view);
  resolveRead(null);
  await Promise.all(tasks);

  assert.equal(watchCalls, 0);
  assert.equal(view.fileIconStopped, true);
  assert.equal(view.closed, closed);
  assert.deepEqual([...view.closed], ["tab-c"]);
});
