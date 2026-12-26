/**
 * A recoloured copy of the body texture. The pack bodies sample flat squares of
 * one palette, so a colour multiplied over the blue body turns nearly black.
 * Here the body's own shade is swapped for the player's colour and everything
 * else (the dark eyes) is left as it was.
 */
import * as THREE from 'three';

const SIZE = 512;
const cache = new Map<string, THREE.Texture>();

type Rgb = [number, number, number];

const lum = ([r, g, b]: Rgb) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Same colour family: the channels keep their proportions. */
export function isBodyShade(pixel: Rgb, body: Rgb): boolean {
  const ratio = lum(pixel) / Math.max(1, lum(body));
  if (ratio < 0.55 || ratio > 1.8) return false;
  const unit = (c: Rgb) => {
    const length = Math.hypot(...c) || 1;
    return c.map((v) => v / length);
  };
  const a = unit(pixel);
  const b = unit(body);
  return Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!) < 0.22;
}

export function repaintPixel(pixel: Rgb, body: Rgb, target: Rgb): Rgb {
  if (!isBodyShade(pixel, body)) return pixel;
  const shade = lum(pixel) / Math.max(1, lum(body));
  return target.map((v) => Math.min(255, Math.round(v * shade))) as Rgb;
}

/** The shade most of the mesh is painted with. */
function bodyShade(pixels: Uint8ClampedArray, geometry: THREE.BufferGeometry, flipY: boolean): Rgb | null {
  const uv = geometry.getAttribute('uv');
  if (!uv) return null;
  const counts = new Map<string, { rgb: Rgb; n: number }>();
  for (let i = 0; i < uv.count; i++) {
    const u = ((uv.getX(i) % 1) + 1) % 1;
    let v = ((uv.getY(i) % 1) + 1) % 1;
    if (flipY) v = 1 - v;
    const at = (Math.min(SIZE - 1, Math.floor(v * SIZE)) * SIZE + Math.min(SIZE - 1, Math.floor(u * SIZE))) * 4;
    const rgb: Rgb = [pixels[at]!, pixels[at + 1]!, pixels[at + 2]!];
    const key = rgb.join();
    const hit = counts.get(key);
    if (hit) hit.n += 1;
    else counts.set(key, { rgb, n: 1 });
  }
  return [...counts.values()].sort((a, b) => b.n - a.n)[0]?.rgb ?? null;
}

/** Null when the texture's picture cannot be read (not loaded, or blocked). */
export function paintedBodyMap(map: THREE.Texture, geometry: THREE.BufferGeometry, color: number): THREE.Texture | null {
  const image = map.image as (CanvasImageSource & { width?: number; complete?: boolean }) | undefined;
  if (typeof document === 'undefined' || !image?.width || image.complete === false) return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  try {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(image, 0, 0, SIZE, SIZE);
    const data = ctx.getImageData(0, 0, SIZE, SIZE);
    const body = bodyShade(data.data, geometry, map.flipY);
    if (!body) return null;
    const key = `${map.uuid}:${body.join()}:${color}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const target: Rgb = [(color >> 16) & 255, (color >> 8) & 255, color & 255];
    const memo = new Map<number, Rgb>();
    for (let i = 0; i < data.data.length; i += 4) {
      const packed = (data.data[i]! << 16) | (data.data[i + 1]! << 8) | data.data[i + 2]!;
      let out = memo.get(packed);
      if (!out) {
        out = repaintPixel([data.data[i]!, data.data[i + 1]!, data.data[i + 2]!], body, target);
        memo.set(packed, out);
      }
      data.data[i] = out[0];
      data.data[i + 1] = out[1];
      data.data[i + 2] = out[2];
    }
    ctx.putImageData(data, 0, 0);
    const texture = map.clone();
    texture.source = new THREE.Source(canvas);
    texture.needsUpdate = true;
    cache.set(key, texture);
    return texture;
  } catch {
    return null;
  }
}
