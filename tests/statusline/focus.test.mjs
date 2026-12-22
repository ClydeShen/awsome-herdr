import test from "node:test";
import assert from "node:assert/strict";
import { cwdMenuChoices, folderLabel, resolveFocusedContext } from "../../mods/awsome-statusline/focus.js";

test("folderLabel formats POSIX, Windows, home, and root paths cleanly", () => {
  assert.equal(folderLabel("", "/home/alice"), null);
  assert.equal(folderLabel("/home/alice", "/home/alice"), "~");
  assert.equal(folderLabel("/home/alice/", "/home/alice"), "~");
  assert.equal(folderLabel("C:\\Users\\Alice\\", "c:/users/alice"), "~");
  assert.equal(folderLabel("D:\\Repos\\awsome-herdr\\", "C:\\Users\\Alice"), "awsome-herdr");
  assert.equal(folderLabel("/var/log/app/", "/home/alice"), "app");
  assert.equal(folderLabel("/", "/home/alice"), "/");
  assert.equal(folderLabel("C:\\", "C:\\Users\\Alice"), "C:\\");
});

test("resolveFocusedContext prefers focused pane cwd and branch over space defaults", () => {
  const ctx = resolveFocusedContext({
    focused: { pane: "p2", cwd: "/fallback" },
    panes: [
      { pane: "p1", cwd: "/repo", branch: "main" },
      { pane: "p2", cwd: "/repo-wt/packages/ui", branch: "feat/ui" },
    ],
    spaces: [{ id: "s1", active: true, folder: "/repo", branch: "main", machine: null }],
    home: "/home/alice",
  });
  assert.equal(ctx.cwd, "/repo-wt/packages/ui");
  assert.equal(ctx.folder, "ui");
  assert.equal(ctx.branch, "feat/ui");
  assert.equal(ctx.machine, null);
});

test("resolveFocusedContext falls back to focused cwd and active space folder/branch", () => {
  const ctx = resolveFocusedContext({
    focused: { pane: null, cwd: null },
    panes: [],
    spaces: [{ id: "s1", active: true, folder: "/srv/app", branch: "release", machine: "prod-box" }],
    home: "/home/alice",
  });
  assert.equal(ctx.cwd, "/srv/app");
  assert.equal(ctx.folder, "app");
  assert.equal(ctx.branch, "release");
  assert.equal(ctx.machine, "prod-box");
});

test("cwdMenuChoices builds local handoff actions and hides local-only actions on remote spaces", () => {
  const local = cwdMenuChoices({
    cwd: "D:\\Repos\\app",
    machine: null,
    hasFiles: true,
    editors: [{ name: "VS Code", exe: "code" }],
    platform: "windows",
  });
  assert.deepEqual(
    local.map((c) => (c === "-" ? "-" : c.label)),
    ["Show in files", "Open terminal here", "Open in VS Code", "-", "Copy path", "Reveal in Explorer"],
  );

  const remote = cwdMenuChoices({
    cwd: "/srv/app",
    machine: "dev-vm",
    hasFiles: false,
    editors: [{ name: "VS Code", exe: "code" }],
    platform: "macos",
  });
  assert.deepEqual(
    remote.map((c) => (c === "-" ? "-" : c.label)),
    ["Open terminal here", "-", "Copy path"],
  );
});
