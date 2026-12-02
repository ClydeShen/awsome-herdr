import test from "node:test";
import assert from "node:assert/strict";
import {
  PASTE_END,
  agentLabel,
  agentSendState,
  fenceFor,
  itemAt,
  languageTag,
  nextIndex,
  parseSendResult,
  pickAgent,
  stripPasteEnd,
} from "../../mods/awsome-viewer/agent-send.js";

test("languageTag handles POSIX, Windows, uppercase, and extensionless paths", () => {
  assert.equal(languageTag("src/app.ts"), "ts");
  assert.equal(languageTag("C:\\Repo\\file.YML"), "yaml");
  assert.equal(languageTag("Makefile"), "");
  assert.equal(languageTag("archive.tar.unknown"), "");
});

test("fenceFor and stripPasteEnd handle backticks and bracketed paste end", () => {
  assert.equal(fenceFor("plain text"), "```");
  assert.equal(fenceFor("```js\ncode\n```"), "````");
  assert.equal(stripPasteEnd(`a${PASTE_END}b${PASTE_END}`), "ab");
});

test("pickAgent prefers preferredAddress, then focused, then highest seq", () => {
  const list = [
    { space: "A", address: "a1", focused: false, seq: 1 },
    { space: "A", address: "a2", focused: true, seq: 2 },
    { space: "A", address: "a3", focused: false, seq: 5 },
    { space: "B", address: "b1", focused: true, seq: 9 },
  ];
  assert.equal(pickAgent(list, "A", "a1")?.address, "a1");
  assert.equal(pickAgent(list, "A", "missing")?.address, "a2");
  assert.equal(
    pickAgent(
      list.map((a) => ({ ...a, focused: false })),
      "A",
    )?.address,
    "a3",
  );
  assert.equal(pickAgent(list, "C"), null);
});

test("agentSendState maps idle, done, working, blocked, and missing", () => {
  assert.deepEqual(agentSendState("idle", null), { can: false, anyway: false, message: "No agent in this space", tone: "blocked" });
  assert.deepEqual(agentSendState("idle", "Claude"), { can: true, anyway: false, message: null, tone: null });
  assert.deepEqual(agentSendState("done", "Claude"), { can: true, anyway: false, message: null, tone: null });
  assert.equal(agentSendState("working", "Claude").anyway, true);
  assert.equal(agentSendState("blocked", "Claude").can, false);
  assert.equal(agentSendState("unknown", "Claude").message, "Claude is not ready.");
});

test("parseSendResult handles non-zero exit, invalid JSON, started false, and started true", () => {
  assert.equal(parseSendResult({ code: 1, stderr: "", stdout: "" }, "Custom fail").error, "Custom fail");
  assert.equal(parseSendResult({ code: 0, stdout: "not-json" }).error, "Invalid response from hc send");
  assert.equal(parseSendResult({ code: 0, stdout: "null" }).error, "Invalid response from hc send");
  assert.equal(parseSendResult({ code: 0, stdout: '{"started":false,"error":"Busy"}' }).error, "Busy");
  assert.deepEqual(parseSendResult({ code: 0, stdout: '{"started":true}' }), { ok: true, started: true, error: null });
});

test("agentLabel, itemAt, and nextIndex behave consistently", () => {
  assert.equal(agentLabel(null), null);
  assert.equal(agentLabel({ pane_name: "P", program: { name: "Claude" }, title: "T" }), "P");
  assert.equal(agentLabel({ program: { name: "Claude" } }), "Claude");
  assert.equal(agentLabel({}), "Agent");

  assert.deepEqual(itemAt(25, [20, 30, 10]), { index: 1, top: 20 });
  assert.equal(itemAt(60, [20, 30, 10]), null);

  assert.equal(nextIndex(0, 0, 1), -1);
  assert.equal(nextIndex(-1, 3, 1), 0);
  assert.equal(nextIndex(-1, 3, -1), 2);
  assert.equal(nextIndex(0, 3, -1), 2);
  assert.equal(nextIndex(2, 3, 1), 0);
});
