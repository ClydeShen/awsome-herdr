const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function isMermaidLang(lang) {
  return (
    String(lang ?? "")
      .trim()
      .toLowerCase() === "mermaid"
  );
}

export function isMermaidFile(path) {
  return /\.(?:mermaid|mmd)$/i.test(String(path ?? ""));
}

export function mermaidKey(code, light) {
  const input = `${light ? "L" : "D"}\n${String(code ?? "")}`;
  let h1 = 2166136261;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 16777619);
    h2 = Math.imul(h2 ^ ch, 2246822519);
  }
  return `mmd2-${(h1 >>> 0).toString(16)}-${(h2 >>> 0).toString(16)}`;
}

function utf8Bytes(text) {
  const bytes = [];
  for (let i = 0; i < text.length; i++) {
    let cp = text.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (next - 0xdc00);
        i++;
      }
    }
    if (cp < 0x80) bytes.push(cp);
    else if (cp < 0x800) bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    else if (cp < 0x10000) bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    else bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
  }
  return bytes;
}

export function encodeBase64Url(text) {
  const bytes = utf8Bytes(String(text ?? ""));
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const has1 = i + 1 < bytes.length;
    const has2 = i + 2 < bytes.length;
    const b1 = has1 ? bytes[i + 1] : 0;
    const b2 = has2 ? bytes[i + 2] : 0;
    const n = (b0 << 16) | (b1 << 8) | b2;
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    if (has1) out += B64[(n >> 6) & 63];
    if (has2) out += B64[n & 63];
  }
  return out;
}

export function mermaidInkUrl(code, light) {
  const themeName = light ? "default" : "dark";
  return `https://mermaid.ink/img/${encodeBase64Url(code)}?type=png&theme=${themeName}&bgColor=!00000000`;
}

export function readPngSize(bytes) {
  if (!bytes || bytes.length < 24) return null;
  if (bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) return null;
  const u32 = (o) => ((bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0;
  const width = u32(16);
  const height = u32(20);
  if (!width || !height) return null;
  return { width, height };
}

export async function renderMermaidPng(code, { light, cacheDir, cacheRel, readFile, fetchFile, renderLocal = null }) {
  const key = mermaidKey(code, light);
  const filePath = `${cacheDir}/${key}.png`;
  const copy = `${cacheRel}/${key}.png`;
  const existing = await readFile(filePath).catch(() => null);
  const existingSize = readPngSize(existing);
  if (existingSize) return { key, copy, ...existingSize };

  if (renderLocal) {
    const ok = await renderLocal(code, { light, outPath: filePath, cacheDir, key }).catch(() => false);
    if (ok) {
      const localBytes = await readFile(filePath).catch(() => null);
      const localSize = readPngSize(localBytes);
      if (localSize) return { key, copy, ...localSize };
    }
  }

  const downloaded = await fetchFile(mermaidInkUrl(code, light), `${cacheDir}/${key}`).catch(() => null);
  if (!downloaded) return { key, error: "Render failed" };
  const bytes = await readFile(downloaded).catch(() => null);
  const size = readPngSize(bytes);
  if (!size) return { key, error: "Invalid diagram" };
  return { key, copy, ...size };
}
