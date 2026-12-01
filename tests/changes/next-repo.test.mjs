import test from "node:test";
import assert from "node:assert/strict";
import { orderSpacesAfter } from "../../mods/awsome-changes/git/model.js";

test("orderSpacesAfter orders spaces circularly after activeId and deduplicates folder+machine", () => {
  const list = [
    { id: "s1", folder: "/repo/a", machine: null },
    { id: "s2", folder: "/repo/b", machine: null },
    { id: "s3", folder: "/repo/a", machine: null },
    { id: "s4", folder: "", machine: null },
    { id: "s5", folder: "/repo/c", machine: "ssh-box" },
    { id: "s6", folder: "/repo/a", machine: "ssh-box" },
  ];
  assert.deepEqual(
    orderSpacesAfter(list, "s2").map((s) => s.id),
    ["s3", "s5", "s6"],
  );
  assert.deepEqual(
    orderSpacesAfter(list, "s5").map((s) => s.id),
    ["s6", "s1", "s2"],
  );
  assert.deepEqual(orderSpacesAfter([{ id: "s1", folder: "/repo/a", machine: null }], "s1"), []);
});
