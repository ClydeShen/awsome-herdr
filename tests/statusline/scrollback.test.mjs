import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "herdr") return { url: "scrollback-test:herdr", shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "scrollback-test:herdr") return { format: "module", source: "export const run = () => {};", shortCircuit: true };
    return next(url, context);
  },
});

const { formatScrollbackChip } = await import("../../mods/awsome-statusline/widgets/scrollback.js");

test("formatScrollbackChip is hidden at bottom, on alt-screen, or on mod panes", () => {
  assert.equal(formatScrollbackChip(null), null);
  assert.equal(formatScrollbackChip({ terminal: null, scroll: { from_bottom: 10 } }), null);
  assert.equal(formatScrollbackChip({ terminal: "t1", scroll: null }), null);
  assert.equal(formatScrollbackChip({ terminal: "t1", scroll: { from_bottom: 0 } }), null);
});

test("formatScrollbackChip returns pinned accent chip when scrolled up in history", () => {
  const chip = formatScrollbackChip({ terminal: "t1", scroll: { from_bottom: 24 } });
  assert.equal(chip?.text, "Bottom");
  assert.equal(chip?.pin, true);
  assert.equal(chip?.tone, "accent");
});
