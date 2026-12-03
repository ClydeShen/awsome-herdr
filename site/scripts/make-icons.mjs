// One-off generator for favicon.ico (32px, PNG-in-ICO) and apple-touch-icon.png (180px). Run: npm run icons
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const pub = join(dirname(fileURLToPath(import.meta.url)), "..", "public");

const mark = (stroke, accent) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><rect x="1" y="1" width="26" height="26" rx="7" fill="none" stroke="${stroke}" stroke-width="1.6"/><path d="M10.8 14.8H26.2V20.2a5.8 5.8 0 0 1-5.8 5.8H10.8z" fill="${accent}"/><path d="M10 1.8V26.2M10 14H26.2" stroke="${stroke}" stroke-width="1.6" fill="none"/></svg>`;

const png32 = await sharp(Buffer.from(mark("#0a0a0a", "#1e6ef4")), { density: 384 }).resize(32, 32).png().toBuffer();
const head = Buffer.alloc(22);
head.writeUInt16LE(1, 2); // type: icon
head.writeUInt16LE(1, 4); // one image
head[6] = 32;
head[7] = 32;
head.writeUInt16LE(1, 10); // planes
head.writeUInt16LE(32, 12); // bit depth
head.writeUInt32LE(png32.length, 14);
head.writeUInt32LE(22, 18);
writeFileSync(join(pub, "favicon.ico"), Buffer.concat([head, png32]));

const glyph = await sharp(Buffer.from(mark("#fafafa", "#0091ff")), { density: 1200 }).resize(110, 110).png().toBuffer();
await sharp({ create: { width: 180, height: 180, channels: 4, background: "#0a0a0a" } })
  .composite([{ input: glyph, gravity: "center" }])
  .png()
  .toFile(join(pub, "apple-touch-icon.png"));
