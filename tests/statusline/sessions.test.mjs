import test from "node:test";
import assert from "node:assert/strict";
import {
  collectHiddenSessions,
  formatSessionAge,
  formatSessionsChip,
  statusLabel,
  terminalDisplayTitle,
  terminalMatchesMachine,
} from "../../mods/awsome-statusline/widgets/sessions-model.js";

test("terminalMatchesMachine scopes local and remote terminal addresses", () => {
  assert.equal(terminalMatchesMachine("t7y", null), true);
  assert.equal(terminalMatchesMachine("devbox/t7y", null), false);
  assert.equal(terminalMatchesMachine("devbox/t7y", "devbox"), true);
  assert.equal(terminalMatchesMachine("other/t7y", "devbox"), false);
  assert.equal(terminalMatchesMachine("t7y", "devbox"), false);
});

test("terminalDisplayTitle falls back cleanly from name to program, agent, argv, and address", () => {
  assert.equal(terminalDisplayTitle({ address: "t1", name: "API server", program: { name: "node" } }), "API server");
  assert.equal(terminalDisplayTitle({ address: "t2", program: { name: "Claude Code" }, agent: "claude-code" }), "Claude Code");
  assert.equal(terminalDisplayTitle({ address: "t3", agent: "codex" }), "codex");
  assert.equal(terminalDisplayTitle({ address: "t4", argv: ["/usr/bin/python3", "serve.py"] }), "python3");
  assert.equal(terminalDisplayTitle({ address: "t5" }), "t5");
});

test("collectHiddenSessions finds unattached live terminals and settled tabs for the active machine", () => {
  const terminals = [
    { address: "t1", state: "live", name: "Main shell", status: null, cwd: "/work/app" },
    { address: "t2", state: "live", name: "Sub-worker", status: "working", parent: "t1", cwd: "/work/app/pkg" },
    { address: "t3", state: "live", name: "Need input", status: "blocked", cwd: "/work/api" },
    { address: "t4", state: "exited", name: "Old task", status: "done" },
    { address: "remote1/t9", state: "live", name: "Remote job", status: "working" },
  ];
  const panes = [{ pane: "p1", terminal: "t1", tab: "tab-1" }];
  const spaces = [
    {
      id: "s1",
      name: "app",
      machine: null,
      tabs: [
        { id: "tab-1", name: "Main", settled: false, panes: 1, status: null },
        { id: "tab-2", name: "Migration", settled: true, settled_at: 1000, panes: 2, status: "done" },
        { id: "tab-3", name: "Review", settled: true, settled_at: 2000, panes: 1, status: "working" },
      ],
    },
    {
      id: "s2",
      name: "remote",
      machine: "remote1",
      tabs: [{ id: "tab-9", name: "Build", settled: true, settled_at: 3000, panes: 1, status: null }],
    },
  ];

  const local = collectHiddenSessions({ terminals, panes, spaces, machine: null });
  assert.equal(local.total, 4);
  assert.equal(local.hasBlocked, true);
  assert.deepEqual(
    local.background.map((b) => [b.address, b.status, b.isSubagent, b.folder]),
    [
      ["t3", "blocked", false, "api"],
      ["t2", "working", true, "pkg"],
    ],
  );
  assert.deepEqual(
    local.settled.map((s) => [s.tabId, s.spaceName, s.panes]),
    [
      ["tab-3", "app", 1],
      ["tab-2", "app", 2],
    ],
  );

  const remote = collectHiddenSessions({ terminals, panes, spaces, machine: "remote1" });
  assert.equal(remote.total, 2);
  assert.equal(remote.hasBlocked, false);
  assert.equal(remote.background[0].address, "remote1/t9");
  assert.equal(remote.settled[0].tabId, "tab-9");
});

test("collectHiddenSessions isolates sessions strictly to the active Space and prioritizes active-tab helpers", () => {
  const terminals = [
    { address: "t1", state: "live", name: "Main A", cwd: "/work/alpha" },
    { address: "t2", state: "live", name: "Tab helper", status: "working", parent: "t1", cwd: "/work/alpha" },
    { address: "t3", state: "live", name: "Other tab helper", status: "blocked", parent: "t4", cwd: "/work/alpha" },
    { address: "t4", state: "live", name: "Tab 2 A", cwd: "/work/alpha" },
    { address: "t5", state: "live", name: "Space B main", cwd: "/work/beta" },
    { address: "t6", state: "live", name: "Space B helper", status: "blocked", parent: "t5", cwd: "/work/beta" },
    { address: "t7", state: "live", name: "Space A orphan", status: "done", cwd: "/work/alpha/sub" },
  ];
  const panes = [
    { pane: "p1", terminal: "t1", tab: "tab-a1", cwd: "/work/alpha" },
    { pane: "p2", terminal: "t4", tab: "tab-a2", cwd: "/work/alpha" },
    { pane: "p3", terminal: "t5", tab: "tab-b1", cwd: "/work/beta" },
  ];
  const spaces = [
    {
      id: "space-a",
      name: "alpha",
      folder: "/work/alpha",
      machine: null,
      tabs: [
        { id: "tab-a1", name: "Main", active: true, settled: false, panes: 1 },
        { id: "tab-a2", name: "Review", active: false, settled: true, settled_at: 2000, panes: 1 },
      ],
    },
    {
      id: "space-b",
      name: "beta",
      folder: "/work/beta",
      machine: null,
      tabs: [
        { id: "tab-b1", name: "Main", active: true, settled: false, panes: 1 },
        { id: "tab-b2", name: "Other settled", active: false, settled: true, settled_at: 5000, panes: 1 },
      ],
    },
  ];

  const scopedA = collectHiddenSessions({ terminals, panes, spaces, machine: null, spaceId: "space-a", tabId: "tab-a1" });
  assert.deepEqual(
    scopedA.background.map((b) => [b.address, b.sameTab]),
    [
      ["t2", true],
      ["t3", false],
      ["t7", false],
    ],
  );
  assert.deepEqual(
    scopedA.settled.map((s) => s.tabId),
    ["tab-a2"],
  );

  const scopedB = collectHiddenSessions({ terminals, panes, spaces, machine: null, spaceId: "space-b", tabId: "tab-b1" });
  assert.deepEqual(
    scopedB.background.map((b) => [b.address, b.sameTab]),
    [["t6", true]],
  );
  assert.deepEqual(
    scopedB.settled.map((s) => s.tabId),
    ["tab-b2"],
  );
});

test("formatSessionsChip hides when empty and formats background, settled, combined, and blocked states", () => {
  assert.equal(formatSessionsChip({ background: [], settled: [], total: 0, hasBlocked: false }), null);

  const bgOnly = formatSessionsChip({ background: [{}], settled: [], total: 1, hasBlocked: false });
  assert.equal(bgOnly.text, "1 background");
  assert.equal(bgOnly.pin, false);
  assert.equal(bgOnly.tone, null);

  const stOnly = formatSessionsChip({ background: [], settled: [{}, {}], total: 2, hasBlocked: false });
  assert.equal(stOnly.text, "2 settled");

  const bothUrgent = formatSessionsChip({ background: [{}], settled: [{}], total: 2, hasBlocked: true });
  assert.equal(bothUrgent.text, "2 hidden");
  assert.equal(bothUrgent.pin, true);
  assert.equal(bothUrgent.tone, "blocked");
});

test("formatSessionAge and statusLabel format concise labels", () => {
  const now = 1_700_000_000_000;
  assert.equal(formatSessionAge(0, now), "");
  assert.equal(formatSessionAge(now - 20_000, now), "now");
  assert.equal(formatSessionAge(now - 15 * 60_000, now), "15m");
  assert.equal(formatSessionAge(now - 3 * 3_600_000, now), "3h");
  assert.equal(formatSessionAge(now - 2 * 86_400_000, now), "2d");
  assert.equal(statusLabel("blocked"), "Needs you");
  assert.equal(statusLabel("working"), "Working");
  assert.equal(statusLabel("unknown"), "");
});
