import test from "node:test";
import assert from "node:assert/strict";
import {
  encodeBase64Url,
  isMermaidFile,
  isMermaidLang,
  mermaidInkUrl,
  mermaidKey,
  readPngSize,
  renderMermaidPng,
} from "../../mods/awsome-viewer/files/mermaid.js";

function fakePng(width, height) {
  const buf = new Uint8Array(24);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  buf[16] = (width >>> 24) & 0xff;
  buf[17] = (width >>> 16) & 0xff;
  buf[18] = (width >>> 8) & 0xff;
  buf[19] = width & 0xff;
  buf[20] = (height >>> 24) & 0xff;
  buf[21] = (height >>> 16) & 0xff;
  buf[22] = (height >>> 8) & 0xff;
  buf[23] = height & 0xff;
  return buf;
}

test("mermaid helpers detect language/files, hash themes separately, and build mermaid.ink URLs", () => {
  assert.equal(isMermaidLang("mermaid"), true);
  assert.equal(isMermaidLang(" Mermaid "), true);
  assert.equal(isMermaidLang("js"), false);
  assert.equal(isMermaidFile("arch.mermaid"), true);
  assert.equal(isMermaidFile("flow.mmd"), true);
  assert.equal(isMermaidFile("README.md"), false);

  assert.notEqual(mermaidKey("A-->B", true), mermaidKey("A-->B", false));
  const encoded = encodeBase64Url("flowchart LR\n  A-->B");
  assert.ok(/^[A-Za-z0-9_-]+$/.test(encoded));
  const url = mermaidInkUrl("A-->B", false);
  assert.match(url, /^https:\/\/mermaid\.ink\/img\/.+\?type=png&theme=dark/);
});

test("readPngSize and renderMermaidPng cache rendered PNGs and read pixel dimensions", async () => {
  const png = fakePng(800, 400);
  assert.deepEqual(readPngSize(png), { width: 800, height: 400 });
  assert.equal(readPngSize(new Uint8Array([1, 2, 3])), null);

  const files = new Map();
  let fetched = 0;
  const opts = {
    light: false,
    cacheDir: "mock-cache",
    cacheRel: ".cache",
    readFile: async (p) => files.get(p) ?? null,
    fetchFile: async (_url, base) => {
      fetched++;
      const out = `${base}.png`;
      files.set(out, png);
      return out;
    },
  };
  const first = await renderMermaidPng("graph TD\nA-->B", opts);
  assert.equal(fetched, 1);
  assert.equal(first.width, 800);
  assert.equal(first.height, 400);
  assert.match(first.copy, /^\.cache\/mmd2-/);

  const second = await renderMermaidPng("graph TD\nA-->B", opts);
  assert.equal(fetched, 1);
  assert.equal(second.copy, first.copy);
});
