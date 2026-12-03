// Copies repo files the site serves or shows into public/ and renders the OG card. Runs before dev and build.
import { copyFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const site = join(dirname(fileURLToPath(import.meta.url)), "..");
const root = join(site, "..");
const pub = join(site, "public");

for (const name of ["get.sh", "get.ps1"]) copyFileSync(join(root, name), join(pub, name));

// OG card 1200x630: brand mark, wordmark, headline, and the overview still from public/media/shots.
const shot = await sharp(join(pub, "media", "shots", "overview-dark.webp")).resize({ width: 760 }).png().toBuffer();
const card = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<defs><radialGradient id="g" cx="50%" cy="0%" r="70%"><stop offset="0" stop-color="#0091ff" stop-opacity=".28"/><stop offset="1" stop-color="#0a0a0a" stop-opacity="0"/></radialGradient></defs>
<rect width="1200" height="630" fill="#0a0a0a"/><rect width="1200" height="630" fill="url(#g)"/>
<g transform="translate(72 64) scale(1.5)"><rect x="1" y="1" width="26" height="26" rx="7" fill="none" stroke="#fafafa" stroke-width="1.6"/><path d="M10.8 14.8H26.2V20.2a5.8 5.8 0 0 1-5.8 5.8H10.8z" fill="#0091ff"/><path d="M10 1.8V26.2M10 14H26.2" stroke="#fafafa" stroke-width="1.6" fill="none"/></g>
<text x="130" y="97" font-family="Consolas, 'DejaVu Sans Mono', monospace" font-size="34" fill="#fafafa">awsome<tspan fill="#0091ff">-</tspan>herdr</text>
<text x="72" y="200" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="56" font-weight="700" fill="#fafafa">Your agent edits.</text>
<text x="72" y="268" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="56" font-weight="700" fill="#3aa8ff">You review, without</text>
<text x="72" y="336" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="56" font-weight="700" fill="#3aa8ff">leaving Herdr.</text>
<text x="72" y="400" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="26" fill="#a1a1a1">Mods for Herdr. Free and open source.</text>
</svg>`;
await sharp(Buffer.from(card))
  .composite([{ input: shot, left: 440, top: 440, blend: "over" }])
  .png()
  .toFile(join(pub, "og.png"));
