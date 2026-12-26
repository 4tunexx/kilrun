/** Words drawn onto a transparent picture, for writing on clothing. */
import * as THREE from 'three';

const FONT = '900 200px "Arial Black", Impact, sans-serif';
const PAD = 40;
const HEIGHT = 260;
const cache = new Map<string, THREE.CanvasTexture>();

/** Width over height of the picture the words make. */
export function textAspect(text: string): number {
  const ctx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (!ctx) return 1;
  ctx.font = FONT;
  return Math.max(0.6, (ctx.measureText(text).width + PAD * 2) / HEIGHT);
}

export function textTexture(text: string, color: string): THREE.CanvasTexture {
  const key = `${color} ${text}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(textAspect(text) * HEIGHT);
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d')!;
  ctx.font = FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  // A dark or light edge keeps the words readable on any shirt.
  const c = new THREE.Color(color);
  ctx.strokeStyle = c.r * 0.3 + c.g * 0.6 + c.b * 0.1 > 0.25 ? '#111111' : '#ffffff';
  ctx.lineWidth = 22;
  ctx.strokeText(text, canvas.width / 2, HEIGHT / 2);
  ctx.fillStyle = color;
  ctx.fillText(text, canvas.width / 2, HEIGHT / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  cache.set(key, texture);
  return texture;
}
