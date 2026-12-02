import test from "node:test";
import assert from "node:assert/strict";
import { resolveFileTreeTarget, syncSpacePin } from "../../mods/awsome-filetree/util.js";

test("resolveFileTreeTarget switches to the new space when focused is null", () => {
  const spaces = [
    { id: "s1", active: false, folder: "/repo-a", machine: null, tabs: [{ id: "t1", active: true }] },
    { id: "s2", active: true, folder: "/repo-b", machine: "devbox", tabs: [{ id: "t2", active: true }] },
  ];
  const panesWithTerminal = [{ pane: "p2", tab: "t2", terminal: "zsh", cwd: "/repo-b/packages/app", focused: false }];
  assert.deepEqual(
    resolveFileTreeTarget({
      spaces,
      panes: panesWithTerminal,
      focused: null,
      currentSpace: "s1",
      currentRoot: "/repo-a",
      currentOn: null,
      follow: true,
      pinned: null,
      pinnedOn: null,
    }),
    { spaceId: "s2", root: "/repo-b/packages/app", on: "devbox" },
  );

  assert.deepEqual(
    resolveFileTreeTarget({
      spaces,
      panes: [],
      focused: null,
      currentSpace: "s1",
      currentRoot: "/repo-a",
      currentOn: null,
      follow: true,
      pinned: null,
      pinnedOn: null,
    }),
    { spaceId: "s2", root: "/repo-b", on: "devbox" },
  );
});

test("resolveFileTreeTarget ignores stale focused from the old space on space switch", () => {
  const spaces = [
    { id: "s1", active: false, folder: "/repo-a", machine: null, tabs: [{ id: "t1", active: true }] },
    { id: "s2", active: true, folder: "/repo-b", machine: null, tabs: [{ id: "t2", active: true }] },
  ];
  const staleFocused = { space: "s1", tab: "t1", pane: "p1", cwd: "/repo-a/stale" };

  assert.deepEqual(
    resolveFileTreeTarget({
      spaces,
      panes: [{ pane: "p1", tab: "t1", terminal: "bash", cwd: "/repo-a/stale", focused: true }],
      focused: staleFocused,
      currentSpace: "s1",
      currentRoot: "/repo-a/stale",
      currentOn: null,
      follow: true,
      pinned: null,
      pinnedOn: null,
    }),
    { spaceId: "s2", root: "/repo-b", on: null },
  );

  assert.deepEqual(
    resolveFileTreeTarget({
      spaces,
      panes: [
        { pane: "p1", tab: "t1", terminal: "bash", cwd: "/repo-a/stale", focused: true },
        { pane: "p2", tab: "t2", terminal: "bash", cwd: "/repo-b/src", focused: false },
      ],
      focused: staleFocused,
      currentSpace: "s1",
      currentRoot: "/repo-a/stale",
      currentOn: null,
      follow: true,
      pinned: null,
      pinnedOn: null,
    }),
    { spaceId: "s2", root: "/repo-b/src", on: null },
  );
});

test("resolveFileTreeTarget switches to target space folder when new space only has a viewer or diff tab", () => {
  const spaces = [
    { id: "s1", active: false, folder: "/repo-a", machine: null, tabs: [{ id: "t1", active: true }] },
    { id: "s2", active: true, folder: "/repo-b", machine: "remote-1", tabs: [{ id: "t2", active: true }] },
  ];
  const panes = [{ pane: "p2", tab: "t2", terminal: null, cwd: null }];

  assert.deepEqual(
    resolveFileTreeTarget({
      spaces,
      panes,
      focused: { space: "s2", tab: "t2", pane: "p2", cwd: null },
      currentSpace: "s1",
      currentRoot: "/repo-a/sub",
      currentOn: null,
      follow: true,
      pinned: null,
      pinnedOn: null,
    }),
    { spaceId: "s2", root: "/repo-b", on: "remote-1" },
  );
});

test("resolveFileTreeTarget keeps currentRoot on a same-space viewer tab", () => {
  const spaces = [{ id: "s1", active: true, folder: "/repo-a", machine: "m1", tabs: [{ id: "t-view", active: true }] }];
  const panes = [{ pane: "p-view", tab: "t-view", terminal: null, cwd: null }];

  assert.deepEqual(
    resolveFileTreeTarget({
      spaces,
      panes,
      focused: { space: "s1", tab: "t-view", pane: "p-view", cwd: null },
      currentSpace: "s1",
      currentRoot: "/repo-a/sub",
      currentOn: "m1",
      follow: true,
      pinned: null,
      pinnedOn: null,
    }),
    { spaceId: "s1", root: "/repo-a/sub", on: "m1" },
  );
});

test("resolveFileTreeTarget preserves same-space pinned folder while space switch overrides to new space", () => {
  const s1Active = [
    { id: "s1", active: true, folder: "/repo-a", machine: "m1", tabs: [{ id: "t1", active: true }] },
    { id: "s2", active: false, folder: "/repo-b", machine: null, tabs: [{ id: "t2", active: true }] },
  ];
  const s2Active = [
    { id: "s1", active: false, folder: "/repo-a", machine: "m1", tabs: [{ id: "t1", active: true }] },
    { id: "s2", active: true, folder: "/repo-b", machine: null, tabs: [{ id: "t2", active: true }] },
  ];

  assert.deepEqual(
    resolveFileTreeTarget({
      spaces: s1Active,
      panes: [{ pane: "p1", tab: "t1", terminal: "zsh", cwd: "/repo-a/other", focused: true }],
      focused: { space: "s1", tab: "t1", pane: "p1", cwd: "/repo-a/other" },
      currentSpace: "s1",
      currentRoot: "/repo-a/pinned",
      currentOn: "m1",
      follow: false,
      pinned: "/repo-a/pinned",
      pinnedOn: "m1",
    }),
    { spaceId: "s1", root: "/repo-a/pinned", on: "m1" },
  );

  assert.deepEqual(
    resolveFileTreeTarget({
      spaces: s2Active,
      panes: [{ pane: "p1", tab: "t1", terminal: "zsh", cwd: "/repo-a/other", focused: true }],
      focused: { space: "s1", tab: "t1", pane: "p1", cwd: "/repo-a/other" },
      currentSpace: "s1",
      currentRoot: "/repo-a/pinned",
      currentOn: "m1",
      follow: false,
      pinned: "/repo-a/pinned",
      pinnedOn: "m1",
    }),
    { spaceId: "s2", root: "/repo-b", on: null },
  );
});

test("resolveFileTreeTarget resolves drawer focus with pane null and machine prefix", () => {
  const spaces = [{ id: "s1", active: true, folder: "/repo-a", machine: "fallback", tabs: [] }];
  assert.deepEqual(
    resolveFileTreeTarget({
      spaces,
      panes: [],
      focused: { space: "s2", tab: null, pane: null, cwd: "/remote/dir", terminal: "box/pts0" },
      currentSpace: "s1",
      currentRoot: "/repo-a",
      currentOn: "fallback",
      follow: true,
      pinned: null,
      pinnedOn: null,
    }),
    { spaceId: "s1", root: "/remote/dir", on: "box" },
  );
});

test("syncSpacePin saves and restores per-space pins across space switches", () => {
  const tree = { spaceId: "s1", spacePins: new Map(), follow: false, pinned: "/repo-a/sub", pinnedOn: "m1" };
  syncSpacePin(tree, "s2");
  assert.equal(tree.follow, true);
  assert.equal(tree.pinned, null);
  assert.equal(tree.pinnedOn, null);
  assert.deepEqual(tree.spacePins.get("s1"), { follow: false, pinned: "/repo-a/sub", pinnedOn: "m1" });

  tree.spaceId = "s2";
  syncSpacePin(tree, "s1");
  assert.equal(tree.follow, false);
  assert.equal(tree.pinned, "/repo-a/sub");
  assert.equal(tree.pinnedOn, "m1");
  assert.deepEqual(tree.spacePins.get("s2"), { follow: true, pinned: null, pinnedOn: null });
});
