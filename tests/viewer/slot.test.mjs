import test from "node:test";
import assert from "node:assert/strict";
import {
  closeSlotForSpace,
  normalizeSlot,
  openSlotForSpace,
  patchSlotForSpace,
  reconcileSlotVisibility,
  slotForSpace,
  switchSlotSpace,
} from "../../mods/awsome-viewer/files/slot.js";

test("normalizeSlot upgrades legacy single-slot state into bySpace", () => {
  const legacy = { space: "A", file: { path: "/a/one.js", root: "/a", on: null }, n: 42, markdown: "preview" };
  const norm = normalizeSlot(legacy);
  assert.equal(norm.space, "A");
  assert.equal(norm.n, 42);
  assert.deepEqual(norm.bySpace.A, {
    open: true,
    file: { path: "/a/one.js", root: "/a", on: null },
    goto: null,
    markdown: "preview",
    silentDraft: false,
  });
});

test("switching spaces remembers per-space preview and auto hides/restores", () => {
  const fileA = { path: "/a/fileA.js", root: "/a", on: null };
  const fileB = { path: "/b/fileB.js", root: "/b", on: null };

  // Open fileA in space A
  let slot = openSlotForSpace(null, { space: "A", file: fileA, n: 100 });
  assert.equal(slotForSpace(slot, "A")?.file.path, "/a/fileA.js");

  // Switch to space B (no preview open in B) -> wantOpen: false, A preserved
  let sw = switchSlotSpace(slot, "B");
  slot = sw.next;
  assert.equal(sw.wantOpen, false);
  assert.equal(slot.file, null);
  assert.equal(slot.n, 100);
  assert.equal(slotForSpace(slot, "A")?.open, true);

  // Switch back to space A -> fileA restored
  sw = switchSlotSpace(slot, "A");
  slot = sw.next;
  assert.equal(sw.wantOpen, true);
  assert.equal(slot.file.path, "/a/fileA.js");

  // Switch to space B and open fileB
  slot = switchSlotSpace(slot, "B").next;
  slot = openSlotForSpace(slot, { space: "B", file: fileB, n: 200 });

  // Switch B -> A -> B swaps files cleanly with wantOpen: true
  sw = switchSlotSpace(slot, "A");
  slot = sw.next;
  assert.equal(sw.wantOpen, true);
  assert.equal(slot.file.path, "/a/fileA.js");

  sw = switchSlotSpace(slot, "B");
  slot = sw.next;
  assert.equal(sw.wantOpen, true);
  assert.equal(slot.file.path, "/b/fileB.js");
});

test("explicit close or external hide marks space closed and stays closed on return", () => {
  const fileA = { path: "/a/fileA.js", root: "/a", on: null };
  let slot = openSlotForSpace(null, { space: "A", file: fileA, n: 100 });

  slot = closeSlotForSpace(slot, "A");
  assert.equal(slotForSpace(slot, "A")?.open, false);
  assert.equal(slot.file, null);

  const sw = switchSlotSpace(switchSlotSpace(slot, "B").next, "A");
  assert.equal(sw.wantOpen, false);
  assert.equal(sw.next.file, null);

  // External hide after grace window marks open: false; during grace window it waits
  slot = openSlotForSpace(null, { space: "A", file: fileA, n: 300 });
  const pending = { want: true, until: 2000 };
  const during = reconcileSlotVisibility({ slot, activeSpaceId: "A", nodeHidden: true, pending, now: 1500 });
  assert.equal(during.changed, false);
  assert.equal(during.pending, pending);

  const after = reconcileSlotVisibility({ slot, activeSpaceId: "A", nodeHidden: true, pending, now: 2100 });
  assert.equal(after.changed, true);
  assert.equal(slotForSpace(after.slot, "A")?.open, false);
});

test("patchSlotForSpace updates active space entry and top-level projection", () => {
  const fileA = { path: "/a/readme.md", root: "/a", on: null };
  let slot = openSlotForSpace(null, { space: "A", file: fileA, n: 10 });
  slot = patchSlotForSpace(slot, "A", { markdown: "preview", silentDraft: true });
  assert.equal(slot.markdown, "preview");
  assert.equal(slotForSpace(slot, "A")?.markdown, "preview");
  assert.equal(slotForSpace(slot, "A")?.silentDraft, true);
});
