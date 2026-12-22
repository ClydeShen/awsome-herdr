import test from "node:test";
import assert from "node:assert/strict";
import { wheelZoomCommand } from "../../mods/awsome-statusline/wheel-zoom.js";

test("wheelZoomCommand ignores non-Alt or Ctrl/Cmd-modified scroll events", () => {
  const s = {};
  assert.equal(wheelZoomCommand(s, { modifiers: {}, delta_lines: { y: 1 } }, 1000), null);
  assert.equal(wheelZoomCommand(s, { modifiers: { alt: true, control: true }, delta_lines: { y: 1 } }, 1000), null);
  assert.equal(wheelZoomCommand(s, { modifiers: { alt: true, platform: true }, delta_lines: { y: 1 } }, 1000), null);
});

test("wheelZoomCommand maps Alt+mouse-wheel detents with cooldown", () => {
  const s = {};
  assert.equal(wheelZoomCommand(s, { modifiers: { alt: true }, delta_lines: { y: 1 } }, 1000), "app.zoom_in");
  assert.equal(wheelZoomCommand(s, { modifiers: { alt: true }, delta_lines: { y: 1 } }, 1020), "hold");
  assert.equal(wheelZoomCommand(s, { modifiers: { alt: true }, delta_lines: { y: -1 } }, 1100), "app.zoom_out");
});

test("wheelZoomCommand accumulates smooth trackpad deltas and resets on reversal", () => {
  const s = {};
  assert.equal(wheelZoomCommand(s, { modifiers: { alt: true }, delta: { y: 20 } }, 1000), "hold");
  assert.equal(wheelZoomCommand(s, { modifiers: { alt: true }, delta: { y: 25 } }, 1050), "app.zoom_in");
  assert.equal(wheelZoomCommand(s, { modifiers: { alt: true }, delta: { y: -30 } }, 1150), "hold");
  assert.equal(wheelZoomCommand(s, { modifiers: { alt: true }, delta: { y: -15 } }, 1200), "app.zoom_out");
});
