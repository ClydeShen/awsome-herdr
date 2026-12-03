import test from "node:test";
import assert from "node:assert/strict";
import { helpersFolded, leadingEmoji, markGlyph, nameBesideMark, sinceOf, untimed } from "../../mods/awsome-sidebar/look.js";

test("the mark shows the first letter, upper-cased", () => {
  assert.equal(markGlyph("trailmap"), "T");
  assert.equal(markGlyph("api-service"), "A");
});

test("the mark shows a whole leading emoji, including keycaps, flags and joined sequences", () => {
  assert.equal(markGlyph("🚀 launch"), "🚀");
  assert.equal(markGlyph("1️⃣ first"), "1️⃣");
  assert.equal(markGlyph("🇯🇵 trip"), "🇯🇵");
  assert.equal(markGlyph("👩‍💻 dev"), "👩‍💻");
  assert.equal(leadingEmoji("plain"), undefined);
  assert.equal(leadingEmoji("7 plain"), undefined);
});

test("an empty name still gets a mark", () => {
  assert.equal(markGlyph(""), "?");
});

test("the name beside a mark drops the emoji the mark already shows", () => {
  assert.equal(nameBesideMark("🚀 launch"), "launch");
  assert.equal(nameBesideMark("🚀launch"), "launch");
  assert.equal(nameBesideMark("launch"), "launch");
});

test("helpers: the layout option decides until the person chooses", () => {
  assert.equal(helpersFolded(undefined, "show", false), false);
  assert.equal(helpersFolded(undefined, "folded", false), true);
  assert.equal(helpersFolded(undefined, undefined, false), false);
});

test("helpers: the person's own fold wins over the option, both ways", () => {
  assert.equal(helpersFolded(false, "folded", false), false);
  assert.equal(helpersFolded(true, "show", false), true);
});

test("helpers: a helper that needs you always shows", () => {
  assert.equal(helpersFolded(undefined, "folded", true), false);
  assert.equal(helpersFolded(true, "show", true), false);
});

test("since: the core's time wins over a local record", () => {
  const seen = { t1: { s: "idle", at: 100 } };
  assert.equal(sinceOf({ address: "t1", since: 500 }, seen), 500);
});

test("since: a null time falls back to the local record, then to 0", () => {
  const seen = { t1: { s: "idle", at: 100 } };
  assert.equal(sinceOf({ address: "t1", since: null }, seen), 100);
  assert.equal(sinceOf({ address: "t2", since: null }, seen), 0);
});

test("since: a time of 0 is the core's, not a gap", () => {
  assert.equal(sinceOf({ address: "t1", since: 0 }, { t1: { s: "idle", at: 100 } }), 0);
});

test("only agents without a core time need the local record", () => {
  const list = [{ address: "a", since: 1 }, { address: "b", since: null }, { address: "c" }];
  assert.deepEqual(
    untimed(list).map((a) => a.address),
    ["b", "c"],
  );
});
