// The training maps' panoramas, graded from the two skies the project already has:
// the uploaded moonlit night and Synty's SimpleSky dome texture.
// Run: node scripts/make-map-skies.mjs
import { existsSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';

const OUT = 'public/game/textures/sky';
const NIGHT = 'public/uploads/site/bg-4ebd30af0e98a0fd.png';
const SYNTY = 'SourceFiles/Textures/Simple_Sky_Texture_01.png';
const W = 2048;
const H = 1024;

mkdirSync(OUT, { recursive: true });
await sharp(NIGHT).resize(W, H).png().toFile(`${OUT}/moonlit.png`);
await sharp(NIGHT).resize(W, H).recomb([[1.5, 0.15, 0.1], [0.1, 0.55, 0.05], [0.1, 0.05, 0.45]]).modulate({ saturation: 0.55, brightness: 0.8 }).png().toFile(`${OUT}/blood-moon.png`);

if (existsSync(SYNTY)) {
  // SimpleSky is wrapped on a dome, so its height runs from horizon to zenith: the
  // top half of a panorama. Below the horizon it darkens into the void.
  const dome = await sharp(SYNTY).extract({ left: 0, top: 2, width: 256, height: 126 }).resize(W, H / 2, { fit: 'fill' }).removeAlpha().png().toBuffer();
  const horizon = await sharp(dome).extract({ left: 0, top: H / 2 - 24, width: W, height: 1 }).resize(W, H / 2, { fit: 'fill' }).png().toBuffer();
  const shade = Buffer.from(
    `<svg width="${W}" height="${H / 2}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a1020" stop-opacity="0"/><stop offset="0.35" stop-color="#0a1020" stop-opacity="1"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`
  );
  const below = await sharp(horizon).composite([{ input: shade }]).png().toBuffer();
  const pano = await sharp({ create: { width: W, height: H, channels: 3, background: '#0a1020' } })
    .composite([{ input: dome, left: 0, top: 0 }, { input: below, left: 0, top: H / 2 }])
    .png()
    .toBuffer();
  await sharp(pano).modulate({ saturation: 0.45, brightness: 0.85 }).png().toFile(`${OUT}/clear-day.png`);
  await sharp(pano).recomb([[1.15, 0.3, 0.05], [0.12, 0.7, 0.08], [0.1, 0.12, 0.6]]).modulate({ saturation: 0.4, brightness: 0.75 }).png().toFile(`${OUT}/sunset.png`);
}
