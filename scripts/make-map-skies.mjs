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
