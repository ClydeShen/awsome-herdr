import test from "node:test";
import assert from "node:assert/strict";
import { entryMethods } from "../../mods/awsome-filetree/entries.js";

const mk = () =>
  Object.assign(
    {
      entries: new Map([
        [
          "",
          [
            { name: "b.txt", dir: false },
            { name: "a", dir: true },
          ],
        ],
      ]),
      holds: new Map(),
      sizes: new Map([["", 1]]),
    },
    entryMethods,
  );
const names = (list) => list.map((e) => e.name);

test("putEntry adds the entry in folders-first order and clears the size cache", () => {
  const t = mk();
  assert.equal(t.putEntry("", { name: "c.txt", dir: false }), true);
  assert.deepEqual(names(t.entries.get("")), ["a", "b.txt", "c.txt"]);
  assert.equal(t.sizes.has(""), false);
});

test("putEntry of an existing name returns false and does not duplicate", () => {
  const t = mk();
  assert.equal(t.putEntry("", { name: "a", dir: true }), false);
  assert.equal(t.entries.get("").length, 2);
});

test("putEntry into a folder that is not loaded returns false", () => {
  const t = mk();
  assert.equal(t.putEntry("nope", { name: "x", dir: false }), false);
  assert.equal(t.entries.has("nope"), false);
});

test("dropEntry returns the entry and removes it; a missing name gives null", () => {
  const t = mk();
  assert.deepEqual(t.dropEntry("", "b.txt"), { name: "b.txt", dir: false });
  assert.deepEqual(names(t.entries.get("")), ["a"]);
  assert.equal(t.dropEntry("", "zzz"), null);
});

test("holds: an add shows in withHolds, sorted after folders; a del drops its name", () => {
  const t = mk();
  const list = [{ name: "a", dir: true }];
  const h = t.hold({ kind: "add", folder: "", name: "n.txt", entry: { name: "n.txt", dir: false } });
  assert.deepEqual(names(t.withHolds("", list)), ["a", "n.txt"]);

  t.hold({ kind: "del", folder: "", name: "a" });
  assert.deepEqual(names(t.withHolds("", list)), ["n.txt"]);

  t.release(h);
  assert.equal(names(t.withHolds("", list)).includes("n.txt"), false);
});

test("holds: another folder's list is returned unchanged, the same instance", () => {
  const t = mk();
  const list = [{ name: "a", dir: true }];
  t.hold({ kind: "add", folder: "", name: "n.txt", entry: { name: "n.txt", dir: false } });
  assert.equal(t.withHolds("sub", list), list);
});

test("withHolds with no holds returns the same instance", () => {
  const t = mk();
  const list = [{ name: "a", dir: true }];
  assert.equal(t.withHolds("", list), list);
});
