import test from "node:test";
import assert from "node:assert/strict";
import { resolveActiveLocation } from "../../mods/awsome-changes/git/model.js";

test("resolveActiveLocation prefers focused terminal cwd on the active tab", () => {
  const spaces = [{ id: "s1", active: true, folder: "/repo/space", machine: "box-1", tabs: [{ id: "t1", active: true }] }];
  const panes = [
    { tab: "t1", cwd: "/repo/first", focused: false },
    { tab: "t1", cwd: "/repo/focused", focused: true },
    { tab: "t2", cwd: "/repo/other-tab", focused: true },
  ];
  const focused = { space: "s1", pane: "p2", cwd: "/repo/stale-focused" };
  assert.deepEqual(resolveActiveLocation({ spaces, panes, focused, diffTabs: {} }), {
    cwd: "/repo/focused",
    on: "box-1",
  });
});

test("resolveActiveLocation does not leak cross-space focused.cwd over space.folder", () => {
  const spaces = [
    { id: "s1", active: false, folder: "/repo/old", machine: null, tabs: [{ id: "t1", active: true }] },
    { id: "s2", active: true, folder: "/repo/new", machine: "ssh-host", tabs: [{ id: "t2", active: true }] },
  ];
  const focused = { space: "s1", pane: "p1", cwd: "/repo/old/sub" };
  assert.deepEqual(resolveActiveLocation({ spaces, panes: [], focused, diffTabs: {} }), {
    cwd: "/repo/new",
    on: "ssh-host",
  });
});

test("resolveActiveLocation uses focused.cwd when focused.pane is null or same space", () => {
  const spaces = [{ id: "s2", active: true, folder: "/repo/new", machine: null, tabs: [{ id: "t2", active: true }] }];
  assert.deepEqual(
    resolveActiveLocation({
      spaces,
      panes: [],
      focused: { space: "s1", pane: null, cwd: "/repo/global" },
      diffTabs: {},
    }),
    { cwd: "/repo/global", on: null },
  );
  assert.deepEqual(
    resolveActiveLocation({
      spaces,
      panes: [],
      focused: { space: "s2", pane: "p1", cwd: "/repo/same-space" },
      diffTabs: {},
    }),
    { cwd: "/repo/same-space", on: null },
  );
});

test("resolveActiveLocation falls back to diffTabs source when active tab has only awsome-changes pane", () => {
  const spaces = [{ id: "s1", active: true, folder: "/repo/space", machine: null, tabs: [{ id: "t1", active: true }] }];
  const panes = [{ tab: "t1", mod: "awsome-changes" }];
  const diffTabs = { s1: { source: { cwd: "/repo/diff-source", on: "remote-1" } } };
  assert.deepEqual(resolveActiveLocation({ spaces, panes, focused: null, diffTabs }), {
    cwd: "/repo/diff-source",
    on: "remote-1",
  });
});
