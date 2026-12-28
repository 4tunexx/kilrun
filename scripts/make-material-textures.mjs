// The cracked stone every ready-made map is built from: a light grey pattern that repeats
// without a seam, so a block's own colour tints it. One tile is 4 m.
// Run: node scripts/make-material-textures.mjs
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';

const SIZE = 512;
const OUT = 'public/game/textures/material';

/** Same numbers every run. */
const hash = (x, y, seed) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const mod = (n, m) => ((n % m) + m) % m;
const smooth = (t) => t * t * (3 - 2 * t);

/** Smooth noise from -1 to 1 with `nx` x `ny` cells per tile; wraps at the edges. */
const noise = (x, y, nx, ny, seed) => {
  const fx = (x / SIZE) * nx;
  const fy = (y / SIZE) * ny;
  const [ix, iy] = [Math.floor(fx), Math.floor(fy)];
  const [tx, ty] = [smooth(fx - ix), smooth(fy - iy)];
  const at = (a, b) => hash(mod(a, nx), mod(b, ny), seed);
  const top = at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx;
  const low = at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx;
  return (top * (1 - ty) + low * ty) * 2 - 1;
};
const cloud = (x, y, cells, seed) => noise(x, y, cells, cells, seed) * 0.55 + noise(x, y, cells * 2, cells * 2, seed + 1) * 0.3 + noise(x, y, cells * 4, cells * 4, seed + 2) * 0.15;
const speck = (x, y, seed) => hash(x, y, seed) * 2 - 1;

const materials = {};

// Cracked stone for the trial maps: big uneven plates with hairline gaps, about a metre across.
{
  const N = 5;
  const seeds = [];
  for (let j = 0; j < N; j += 1) for (let i = 0; i < N; i += 1) seeds.push([((i + 0.15 + hash(i, j, 201) * 0.7) / N) * SIZE, ((j + 0.15 + hash(i, j, 202) * 0.7) / N) * SIZE, hash(i, j, 203)]);
  const span = (a, b) => {
    const d = Math.abs(a - b);
    return Math.min(d, SIZE - d);
  };
  materials.slate = (x, y) => {
    const wx = x + noise(x, y, 8, 8, 204) * 7;
    const wy = y + noise(x, y, 8, 8, 205) * 7;
    let [near, next, tone, other] = [1e9, 1e9, 0, 0];
    for (const [sx, sy, t] of seeds) {
      const d = Math.hypot(span(mod(wx, SIZE), sx), span(mod(wy, SIZE), sy));
      if (d < near) [next, other, near, tone] = [near, tone, d, t];
      else if (d < next) [next, other] = [d, t];
    }
    // Plates of nearly the same shade have grown together: no crack between them.
    const crack = Math.abs(tone - other) > 0.16 ? next - near : 99;
    const line = crack < 2.2 ? -0.3 : crack < 5 ? 0.05 : 0;
    return 0.88 + (tone - 0.5) * 0.09 + line + cloud(x, y, 5, 206) * 0.07 + speck(x, y, 209) * 0.02;
  };
}

mkdirSync(OUT, { recursive: true });
await Promise.all(
  Object.entries(materials).map(async ([name, shade]) => {
    const data = Buffer.alloc(SIZE * SIZE * 3);
    for (let y = 0; y < SIZE; y += 1) for (let x = 0; x < SIZE; x += 1) data.fill(Math.max(0, Math.min(255, Math.round(shade(x, y) * 255))), (y * SIZE + x) * 3, (y * SIZE + x) * 3 + 3);
    const file = await sharp(data, { raw: { width: SIZE, height: SIZE, channels: 3 } }).webp({ quality: 82 }).toFile(`${OUT}/${name}.webp`);
    console.log(name, `${Math.round(file.size / 1024)} KB`);
  })
);
