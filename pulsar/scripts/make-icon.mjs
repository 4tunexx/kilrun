/**
 * Pulsar app icon: the Kilrun K inside a green shield, on a dark plate.
 * Source mark: public/K2.png (transparent red K). Run: node pulsar/scripts/make-icon.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pngToIco from 'png-to-ico';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'pulsar/src-tauri/icons');
fs.mkdirSync(out, { recursive: true });
const sharp = (await import('sharp')).default;

const SIZE = 1024;
const SHIELD = 'M50 4 L92 18 V58 C92 86 72 106 50 116 C28 106 8 86 8 58 V18 Z';
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6ee7b7"/><stop offset="1" stop-color="#059669"/></linearGradient>
    <radialGradient id="p" cx="50%" cy="38%" r="70%"><stop offset="0" stop-color="#16202e"/><stop offset="1" stop-color="#070a10"/></radialGradient>
    <radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#10b981" stop-opacity=".35"/><stop offset="1" stop-color="#10b981" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="${SIZE}" height="${SIZE}" rx="230" fill="url(#p)"/>
  <circle cx="512" cy="520" r="470" fill="url(#glow)"/>
  <g transform="translate(142 92) scale(7.4)">
    <path d="${SHIELD}" fill="#0b1118" fill-opacity=".82" stroke="url(#g)" stroke-width="4.5" stroke-linejoin="round"/>
    <path d="${SHIELD}" fill="none" stroke="#a7f3d0" stroke-opacity=".35" stroke-width="1.2" transform="translate(50 60) scale(.9) translate(-50 -60)"/>
  </g>
</svg>`;

const k = await sharp(path.join(root, 'public/K2.png')).trim().resize(470, 470, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
const master = await sharp(Buffer.from(svg)).composite([{ input: k, left: 277, top: 305 }]).png().toBuffer();

const sizes = { '32x32.png': 32, '64x64.png': 64, '128x128.png': 128, '128x128@2x.png': 256, 'icon.png': 512 };
for (const [name, px] of Object.entries(sizes)) {
  await sharp(master).resize(px, px).png().toFile(path.join(out, name));
}
const layers = [];
for (const px of [16, 24, 32, 48, 64, 128, 256]) layers.push(await sharp(master).resize(px, px).png().toBuffer());
fs.writeFileSync(path.join(out, 'icon.ico'), await pngToIco(layers));
fs.writeFileSync(path.join(out, 'source-1024.png'), master);
fs.copyFileSync(path.join(root, 'public/K2.png'), path.join(root, 'pulsar/ui/K2.png'));
console.log('Pulsar icons written to', out);
