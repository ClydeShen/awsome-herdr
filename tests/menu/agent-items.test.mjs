import test from "node:test";
import assert from "node:assert/strict";
import { agentItems } from "../../mods/awsome-menu/agent-entries.js";

const shape = (items) => items.map((e) => (e === "-" ? "|" : (e.label ?? e))).join(" / ");
const byAct = (items, act) => items.find((e) => e !== "-" && e.act === act);

test("a top-level agent with a pane: Focus, Rename, Pin, Close; no sub-agent items", () => {
  const items = agentItems({ pane: "p1", parent: null, pinned: false, cwd: null, status: "idle" });
  assert.equal(shape(items), "Focus / | / Rename pane / | / Pin / | / Close agent…");
  assert.equal(byAct(items, "keep"), undefined);
  assert.equal(byAct(items, "park"), undefined);
  assert.equal(byAct(items, "copy"), undefined);
});

test("a sub-agent without a pane: Open in split pane, Open in its own tab, Rename greyed out with its reason", () => {
  const items = agentItems({ pane: null, parent: "t1", parentName: "Build", pinned: false, cwd: null, status: "working" });
  assert.equal(shape(items), "Focus / Open in split pane / Open in its own tab / | / Rename pane / | / Pin / | / Close agent…");
  assert.equal(byAct(items, "split")?.icon, "columns");
  const rename = byAct(items, "rename");
  assert.equal(rename.disabled, true);
  assert.equal(rename.reason, "It has no pane to rename");
});

test("a sub-agent with a pane and a parent: Send back to the parent's name, no Open in its own tab", () => {
  const items = agentItems({ pane: "p2", parent: "t1", parentName: "Build", pinned: true, cwd: "D:/x", status: "done" });
  assert.equal(shape(items), "Focus / | / Rename pane / | / Unpin / Send back to Build / | / Copy working directory / | / Close agent…");
  assert.equal(byAct(items, "rename").disabled, false);
  assert.equal(byAct(items, "pin").pinned, true);
});

test("Close asks first only when the agent is working or blocked", () => {
  for (const status of ["working", "blocked"]) {
    assert.equal(byAct(agentItems({ pane: "p1", status }), "close").ask, true, status);
  }
  for (const status of ["idle", "done", null]) {
    assert.equal(byAct(agentItems({ pane: "p1", status }), "close").ask, false, String(status));
  }
});

test("Close is the last item and the only danger item", () => {
  const items = agentItems({ pane: "p2", parent: "t1", parentName: "Build", cwd: "/a", status: "idle" });
  const last = items[items.length - 1];
  assert.equal(last.act, "close");
  assert.equal(last.danger, true);
  assert.equal(items.filter((e) => e !== "-" && e.danger).length, 1);
});

test("separators sit only between groups: none at the ends, never two in a row", () => {
  const cases = [
    { pane: null, parent: null, cwd: null, status: "idle" },
    { pane: "p1", parent: "t1", parentName: "Build", cwd: null, status: "blocked" },
    { pane: null, parent: "t1", parentName: "Build", cwd: "/a", status: "working" },
  ];
  for (const facts of cases) {
    const items = agentItems(facts);
    assert.notEqual(items[0], "-");
    assert.notEqual(items[items.length - 1], "-");
    items.forEach((e, i) => {
      if (e === "-") assert.notEqual(items[i + 1], "-");
    });
  }
});
