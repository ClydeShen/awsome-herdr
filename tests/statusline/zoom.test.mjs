import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const HERDR_STUB = [
  "export const run = () => {};",
  "export const settings = () => ({ zoom: 1 });",
  "export const theme = () => ({});",
  'export const window = () => ({ platform: "windows" });',
  "export const keys = () => [];",
].join("\n");

const UI_STUB =
  "const chain = () => new Proxy(() => chain(), { get: () => () => chain() }); export const div = chain; export const svg = chain; export const h_flex = chain; export const v_flex = chain;";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "herdr") return { url: "zoom-test:herdr", shortCircuit: true };
    if (specifier === "gpui-kit") return { url: "zoom-test:kit", shortCircuit: true };
    if (specifier === "gpui-base") return { url: "zoom-test:base", shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "zoom-test:herdr") return { format: "module", source: HERDR_STUB, shortCircuit: true };
    if (url === "zoom-test:kit" || url === "zoom-test:base") return { format: "module", source: UI_STUB, shortCircuit: true };
    return next(url, context);
  },
});

const { formatZoomChip } = await import("../../mods/awsome-statusline/widgets/zoom.js");

test("formatZoomChip stays icon-only at 100% and pins when scaled", () => {
  const rest = formatZoomChip(1);
  assert.equal(rest.text, "");
  assert.equal(rest.pin, false);

  const up = formatZoomChip(1.15);
  assert.equal(up.text, "115%");
  assert.equal(up.pin, true);

  const down = formatZoomChip(0.9);
  assert.equal(down.text, "90%");
  assert.equal(down.pin, true);
});
