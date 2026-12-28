// The maps' panoramas, all recoloured from one plain sky: the uploaded moonlit night
// that the main Deathrun map uses.
// Run: node scripts/make-map-skies.mjs
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';

const OUT = 'public/game/textures/sky';
const NIGHT = 'public/uploads/site/bg-4ebd30af0e98a0fd.png';
const W = 2048;
const H = 1024;

mkdirSync(OUT, { recursive: true });
const night = await sharp(NIGHT).resize(W, H).removeAlpha().png().toBuffer();
await sharp(night).toFile(`${OUT}/moonlit.png`);
await sharp(night).recomb([[1.5, 0.15, 0.1], [0.1, 0.55, 0.05], [0.1, 0.05, 0.45]]).modulate({ saturation: 0.55, brightness: 0.8 }).png().toFile(`${OUT}/blood-moon.png`);
await sharp(night).modulate({ saturation: 0.6 }).linear([1.35, 1.45, 1.35], [30, 38, 38]).png().toFile(`${OUT}/clear-day.png`);

// Sunset: brightness only, then warmed.
const { data, info } = await sharp(night).raw().toBuffer({ resolveWithObject: true });
for (let i = 0; i < data.length; i += info.channels) {
  const l = 0.3 * data[i] + 0.6 * data[i + 1] + 0.1 * data[i + 2];
  data[i] = Math.min(255, l * 1.9 + 14);
  data[i + 1] = Math.min(255, l * 1.3 + 6);
  data[i + 2] = Math.min(255, l * 0.95 + 4);
}
await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } }).png().toFile(`${OUT}/sunset.png`);

// The Programme's own dark: near black, faint smoke, sparse stars, and a thin belt of
// lit windows on the horizon where the Viewers are. One tint per kind of trial.
{
  const hash = (x, y, s) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const ease = (t) => t * t * (3 - 2 * t);
  /** Smooth noise that wraps round the horizon. */
  const noise = (x, y, nx, ny, s) => {
    const [fx, fy] = [(x / W) * nx, (y / H) * ny];
    const [ix, iy] = [Math.floor(fx), Math.floor(fy)];
    const [tx, ty] = [ease(fx - ix), ease(fy - iy)];
    const at = (a, b) => hash(((a % nx) + nx) % nx, b, s);
    return (at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx) * (1 - ty) + (at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx) * ty;
  };
  const light = new Float32Array(W * H);
  const smoke = new Float32Array(W * H);
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
    const i = y * W + x;
    const up = 1 - Math.abs(y - H / 2) / (H / 2);
    const n = noise(x, y, 6, 4, 1) * 0.5 + noise(x, y, 14, 9, 2) * 0.3 + noise(x, y, 34, 20, 3) * 0.2;
    smoke[i] = Math.max(0, n - 0.38) * 1.5 * (0.35 + up * 0.65) + up ** 6 * 0.35;
    if (y < H * 0.49 && hash(x, y, 4) > 0.9988) light[i] = 0.25 + hash(x, y, 5) * 0.75;
    // Windows: rows of small lit cells in slabs of wall, low over the horizon.
    const [cx, cy] = [Math.floor(x / 5), Math.floor((H * 0.5 - y) / 5)];
    const block = Math.floor(cx / 9);
    if (cy >= 0 && cy < 2 + hash(block, 0, 6) * 9 && cx % 9 > 1 && x % 5 < 2 && Math.abs((H * 0.5 - y) % 5) < 2 && hash(cx, cy, 7) > 0.8) light[i] = -0.55;
  }
  const TINTS = { 'void-blue': [38, 58, 104], 'void-red': [96, 34, 42], 'void-teal': [28, 84, 92], 'void-violet': [72, 48, 112], 'void-amber': [98, 70, 40] };
  for (const [name, tint] of Object.entries(TINTS)) {
    const out = Buffer.alloc(W * H * 3);
    for (let i = 0; i < W * H; i += 1) for (let k = 0; k < 3; k += 1) {
      const glow = light[i] > 0 ? light[i] * [200, 215, 255][k] : -light[i] * [255, 206, 130][k];
      out[i * 3 + k] = Math.min(255, 5 + tint[k] * 0.12 + smoke[i] * tint[k] + glow);
    }
    await sharp(out, { raw: { width: W, height: H, channels: 3 } }).png({ palette: true, quality: 90 }).toFile(`${OUT}/${name}.png`);
  }
}
