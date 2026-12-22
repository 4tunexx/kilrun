// Square "test chamber" panel textures for the training maps.
// Run: node scripts/make-grid-textures.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const SIZE = 256;
const OUT = 'public/game/textures/grid';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc(body), body.length + 4);
  return out;
};
const png = (pixel) => {
  const raw = Buffer.alloc(SIZE * (SIZE * 3 + 1));
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) raw.set(pixel(x, y), y * (SIZE * 3 + 1) + 1 + x * 3);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(SIZE, 0);
  head.writeUInt32BE(SIZE, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

const shade = (rgb, f) => rgb.map((v) => Math.max(0, Math.min(255, Math.round(v * f))));
/** Cheap repeatable grain so large faces are not flat. */
const grain = (x, y) => 1 + ((((x * 73856093) ^ (y * 19349663)) >>> 3) % 9 - 4) / 300;

/** One bevelled panel per tile with a faint quarter grid inside. */
const panel = (base) => (x, y) => {
  const edge = Math.min(x, y, SIZE - 1 - x, SIZE - 1 - y);
  let f = grain(x, y);
  if (edge < 3) f *= 0.55;
  else if (edge < 7) f *= x < y && x + y < SIZE ? 1.18 : y < x && x + y < SIZE ? 1.18 : 0.82;
  else if (x % 64 < 2 || y % 64 < 2) f *= 0.9;
  return shade(base, f);
};
const stripes = (a, b) => (x, y) => {
  const edge = Math.min(x, y, SIZE - 1 - x, SIZE - 1 - y);
  return shade((x + y) % 64 < 32 ? a : b, edge < 4 ? 0.55 : grain(x, y));
};

mkdirSync(OUT, { recursive: true });
// Deliberately neutral: colour comes only from thin light strips that mean something.
const textures = {
  white: panel([166, 166, 161]),
  grey: panel([106, 108, 110]),
  dark: panel([54, 57, 61]),
  hazard: stripes([120, 54, 48], [40, 42, 46]),
  brick: panel([122, 82, 66]),
};
for (const [name, pixel] of Object.entries(textures)) writeFileSync(`${OUT}/${name}.png`, png(pixel));
console.log(Object.keys(textures).join(' '));
