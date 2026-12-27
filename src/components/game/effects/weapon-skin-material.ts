/**
 * Weapon Skin Maker renderer — turns a `WeaponSkinDesign` into live materials.
 *
 * Shared by the Skin Maker preview and in-match weapons, so what authors see
 * is exactly what players get.
 *
 *  - Paint (base + pattern + wear) is generated on a canvas and mapped
 *    TRIPLANAR in weapon-root space, so it works on any mesh with or without
 *    UVs (the FBX weapon pack has none worth using).
 *  - Stickers / text are a separate, non-tiling side projection (weapon side
 *    view, ±Z faces) so a logo appears once, readable from both sides.
 *  - Finishes are a MeshPhysicalMaterial + an onBeforeCompile patch adding a
 *    holographic rainbow, procedural studio reflections (no env map needed —
 *    match scenes don't have one), glitter sparkles and pulsing glow.
 *  - All animated skins share one rAF ticker that drives `uTime`.
 */

import * as THREE from 'three';
import { stickerUrl } from '@/lib/weapon-stickers';
import { addAddonModels, removeAddonModels } from './weapon-addon-models';
import {
  type WeaponSkinDesign,
  type WeaponSkinPattern,
  weaponSkinDesignKey,
} from '@/lib/weapon-skin-design';

const TEX_SIZE = 1024;

// ─── Seeded RNG ────────────────────────────────────────────────────────────

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(size = TEX_SIZE): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

/** Draw `fn` at (x,y) and its wrapped copies so the tile repeats seamlessly. */
function wrapped(size: number, x: number, y: number, r: number, fn: (x: number, y: number) => void) {
  for (const ox of [-size, 0, size]) {
    for (const oy of [-size, 0, size]) {
      const px = x + ox;
      const py = y + oy;
      if (px + r < 0 || px - r > size || py + r < 0 || py - r > size) continue;
      fn(px, py);
    }
  }
}

// ─── Pattern painters (draw one seamless tile of side S) ───────────────────

type PatternCtx = {
  ctx: CanvasRenderingContext2D;
  S: number;
  rnd: () => number;
  c1: string;
  c2: string;
};

const PATTERNS: Record<Exclude<WeaponSkinPattern, 'none'>, (p: PatternCtx) => void> = {
  camo({ ctx, S, rnd, c1, c2 }) {
    for (const col of [c2, c1]) {
      ctx.fillStyle = col;
      for (let i = 0; i < 22; i++) {
        const x = rnd() * S;
        const y = rnd() * S;
        const blobs = 4 + Math.floor(rnd() * 4);
        const base = S * (0.05 + rnd() * 0.07);
        for (let b = 0; b < blobs; b++) {
          const bx = x + (rnd() - 0.5) * base * 2.2;
          const by = y + (rnd() - 0.5) * base * 1.4;
          const rx = base * (0.6 + rnd() * 0.8);
          const ry = rx * (0.5 + rnd() * 0.5);
          const rot = rnd() * Math.PI;
          wrapped(S, bx, by, rx, (px, py) => {
            ctx.beginPath();
            ctx.ellipse(px, py, rx, ry, rot, 0, Math.PI * 2);
            ctx.fill();
          });
        }
      }
    }
  },
  digital({ ctx, S, rnd, c1, c2 }) {
    const cell = S / 32;
    const field: number[] = [];
    for (let i = 0; i < 32 * 32; i++) field.push(rnd());
    // Blur a couple of passes so pixels clump into digital-camo blocks.
    for (let pass = 0; pass < 2; pass++) {
      const next = field.slice();
      for (let y = 0; y < 32; y++)
        for (let x = 0; x < 32; x++) {
          let s = 0;
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) s += field[((y + dy + 32) % 32) * 32 + ((x + dx + 32) % 32)];
          next[y * 32 + x] = s / 9;
        }
      field.splice(0, field.length, ...next);
    }
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 32; x++) {
        const v = field[y * 32 + x];
        if (v > 0.53) ctx.fillStyle = c1;
        else if (v < 0.46) ctx.fillStyle = c2;
        else continue;
        ctx.fillRect(x * cell, y * cell, cell + 0.5, cell + 0.5);
      }
  },
  tiger({ ctx, S, rnd, c1 }) {
    ctx.fillStyle = c1;
    for (let i = 0; i < 14; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const len = S * (0.18 + rnd() * 0.22);
      const w = S * (0.012 + rnd() * 0.02);
      const bend = (rnd() - 0.5) * len * 0.6;
      wrapped(S, x, y, len, (px, py) => {
        ctx.beginPath();
        ctx.moveTo(px - w, py - len / 2);
        ctx.quadraticCurveTo(px + bend, py, px - w * 0.2, py + len / 2);
        ctx.quadraticCurveTo(px + bend + w * 2.2, py, px + w, py - len / 2);
        ctx.closePath();
        ctx.fill();
      });
    }
  },
  stripes({ ctx, S, c1, c2 }) {
    const n = 8;
    const w = S / n;
    for (let i = -n; i < n * 2; i++) {
      ctx.fillStyle = i % 2 === 0 ? c1 : c2;
      ctx.beginPath();
      ctx.moveTo(i * w, 0);
      ctx.lineTo(i * w + w, 0);
      ctx.lineTo(i * w + w + S, S);
      ctx.lineTo(i * w + S, S);
      ctx.closePath();
      ctx.fill();
    }
  },
  hex({ ctx, S, c1 }) {
    const cols = 8;
    const r = S / cols / Math.sqrt(3);
    const h = r * 1.5;
    const rows = Math.round(S / h);
    const rr = S / rows / 1.5;
    ctx.strokeStyle = c1;
    ctx.lineWidth = S * 0.006;
    for (let row = -1; row <= rows + 1; row++)
      for (let col = -1; col <= cols + 1; col++) {
        const cx = (col + (row % 2 ? 0.5 : 0)) * (S / cols);
        const cy = row * rr * 1.5;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = Math.PI / 6 + (k * Math.PI) / 3;
          const x = cx + Math.cos(a) * rr;
          const y = cy + Math.sin(a) * rr;
          if (k === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.stroke();
      }
  },
  carbon({ ctx, S, c1 }) {
    const n = 32;
    const c = S / n;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const horiz = (Math.floor(x / 2) + Math.floor(y / 2)) % 2 === 0;
        const g = horiz
          ? ctx.createLinearGradient(x * c, 0, x * c + c, 0)
          : ctx.createLinearGradient(0, y * c, 0, y * c + c);
        g.addColorStop(0, 'rgba(0,0,0,0.55)');
        g.addColorStop(0.5, c1);
        g.addColorStop(1, 'rgba(0,0,0,0.55)');
        ctx.fillStyle = g;
        ctx.fillRect(x * c, y * c, c, c);
      }
  },
  marble({ ctx, S, rnd, c1, c2 }) {
    ctx.lineCap = 'round';
    for (let v = 0; v < 18; v++) {
      ctx.strokeStyle = v % 3 === 0 ? c2 : c1;
      ctx.lineWidth = S * (0.002 + rnd() * 0.006);
      let x = rnd() * S;
      let y = rnd() * S;
      let a = rnd() * Math.PI * 2;
      for (let s = 0; s < 70; s++) {
        const nx = x + Math.cos(a) * S * 0.012;
        const ny = y + Math.sin(a) * S * 0.012;
        wrapped(S, x, y, S * 0.02, (px, py) => {
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + (nx - x), py + (ny - y));
          ctx.stroke();
        });
        x = (nx + S) % S;
        y = (ny + S) % S;
        a += (rnd() - 0.5) * 0.7;
      }
    }
  },
  dots({ ctx, S, rnd, c1 }) {
    ctx.fillStyle = c1;
    for (let i = 0; i < 260; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const r = S * (rnd() < 0.92 ? 0.0015 + rnd() * 0.003 : 0.006 + rnd() * 0.006);
      wrapped(S, x, y, r, (px, py) => {
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  },
  circuit({ ctx, S, rnd, c1 }) {
    const g = 16;
    const c = S / g;
    ctx.strokeStyle = c1;
    ctx.fillStyle = c1;
    ctx.lineWidth = S * 0.004;
    for (let i = 0; i < 46; i++) {
      let x = Math.floor(rnd() * g);
      let y = Math.floor(rnd() * g);
      ctx.beginPath();
      ctx.moveTo(x * c, y * c);
      const steps = 2 + Math.floor(rnd() * 5);
      for (let s = 0; s < steps; s++) {
        const dir = Math.floor(rnd() * 4);
        const len = 1 + Math.floor(rnd() * 3);
        if (dir === 0) x += len;
        else if (dir === 1) x -= len;
        else if (dir === 2) y += len;
        else y -= len;
        // Diagonal jog for the classic PCB look.
        ctx.lineTo(x * c, y * c);
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x * c, y * c, S * 0.008, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  waves({ ctx, S, c1 }) {
    ctx.strokeStyle = c1;
    ctx.lineWidth = S * 0.006;
    const rows = 12;
    for (let r = 0; r <= rows; r++) {
      const y0 = (r / rows) * S;
      ctx.beginPath();
      for (let x = 0; x <= S; x += S / 64) {
        const y = y0 + Math.sin((x / S) * Math.PI * 4) * (S / rows) * 0.35;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  },
  checker({ ctx, S, c1, c2 }) {
    const n = 8;
    const c = S / n;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        ctx.fillStyle = (x + y) % 2 ? c1 : c2;
        ctx.fillRect(x * c, y * c, c, c);
      }
  },
  flames({ ctx, S, rnd, c1, c2 }) {
    for (const [col, k] of [
      [c2, 1],
      [c1, 0.6],
    ] as const) {
      ctx.fillStyle = col;
      for (let i = 0; i < 10; i++) {
        const x = (i / 10) * S + rnd() * S * 0.05;
        const hgt = S * (0.45 + rnd() * 0.45) * k;
        const w = S * 0.07 * k;
        const tipOffset = (rnd() - 0.5) * w;
        wrapped(S, x, S, hgt, (px, py) => {
          ctx.beginPath();
          ctx.moveTo(px - w, py);
          ctx.bezierCurveTo(px - w * 1.4, py - hgt * 0.5, px + w * 0.8, py - hgt * 0.6, px + tipOffset, py - hgt);
          ctx.bezierCurveTo(px + w * 1.6, py - hgt * 0.45, px + w * 0.6, py - hgt * 0.2, px + w, py);
          ctx.closePath();
          ctx.fill();
        });
      }
    }
  },
  scales({ ctx, S, c1 }) {
    const n = 10;
    const r = S / n / 2;
    ctx.strokeStyle = c1;
    ctx.lineWidth = S * 0.005;
    for (let row = 0; row <= n * 2; row++)
      for (let col = -1; col <= n; col++) {
        const cx = col * r * 2 + (row % 2 ? r : 0);
        const cy = row * r;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI);
        ctx.stroke();
      }
  },
};

// ─── Texture generation ────────────────────────────────────────────────────

function drawBase(ctx: CanvasRenderingContext2D, S: number, d: WeaponSkinDesign) {
  const { base } = d;
  if (base.mode === 'solid') {
    ctx.fillStyle = base.colorA;
  } else if (base.mode === 'radial') {
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.72);
    g.addColorStop(0, base.colorA);
    g.addColorStop(1, base.colorB);
    ctx.fillStyle = g;
  } else {
    // Mirrored gradient (A→B→A) so the tile edges match and repeat seamlessly.
    const a = (base.angle * Math.PI) / 180;
    const dx = Math.cos(a) * S * 0.5;
    const dy = Math.sin(a) * S * 0.5;
    const g = ctx.createLinearGradient(S / 2 - dx, S / 2 - dy, S / 2 + dx, S / 2 + dy);
    g.addColorStop(0, base.colorA);
    g.addColorStop(0.5, base.colorB);
    g.addColorStop(1, base.colorA);
    ctx.fillStyle = g;
  }
  ctx.fillRect(0, 0, S, S);
}

/** Paint one pattern tile into `target`, tiled `repeat`×`repeat` and rotated. */
function drawPattern(
  target: CanvasRenderingContext2D,
  S: number,
  d: WeaponSkinDesign,
  colorOverride?: string
) {
  const p = d.pattern;
  if (p.type === 'none') return;
  const repeat = Math.max(1, Math.round(p.scale * 2));
  const tileSize = Math.round(S / repeat);
  const tile = makeCanvas(tileSize);
  const tctx = tile.getContext('2d')!;
  PATTERNS[p.type]({
    ctx: tctx,
    S: tileSize,
    rnd: mulberry32(p.seed * 9973 + 17),
    c1: colorOverride ?? p.color,
    c2: colorOverride ?? p.color2,
  });
  const pat = target.createPattern(tile, 'repeat');
  if (!pat) return;
  target.save();
  target.globalAlpha = colorOverride ? 1 : p.opacity;
  target.translate(S / 2, S / 2);
  target.rotate((p.rotation * Math.PI) / 180);
  target.translate(-S / 2, -S / 2);
  target.fillStyle = pat;
  // Over-draw so rotation never exposes empty corners.
  target.fillRect(-S, -S, S * 3, S * 3);
  target.restore();
}

function drawWear(ctx: CanvasRenderingContext2D, S: number, d: WeaponSkinDesign) {
  const wear = d.finish.wear;
  if (wear <= 0) return;
  const rnd = mulberry32(d.pattern.seed * 31 + 5);
  ctx.save();
  ctx.lineCap = 'round';
  const count = Math.floor(40 + wear * 420);
  for (let i = 0; i < count; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const len = S * (0.005 + rnd() * 0.04 * wear);
    const a = rnd() * Math.PI * 2;
    ctx.strokeStyle = `rgba(170,176,186,${0.35 + rnd() * 0.5 * wear})`;
    ctx.lineWidth = 0.6 + rnd() * 2.2 * wear;
    wrapped(S, x, y, len, (px, py) => {
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len);
      ctx.stroke();
    });
  }
  // Grime blotches darken the paint.
  for (let i = 0; i < Math.floor(wear * 40); i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = S * (0.02 + rnd() * 0.06);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(20,16,12,${0.25 * wear})`);
    g.addColorStop(1, 'rgba(20,16,12,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();
}

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();
function loadImage(url: string): Promise<HTMLImageElement | null> {
  let p = imageCache.get(url);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      if (!url.startsWith('data:') && !url.startsWith('blob:')) img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
    imageCache.set(url, p);
  }
  return p;
}

/** Stickers in weapon side-view space (x = muzzle→stock, y = bottom→top). */
async function drawDecals(
  color: CanvasRenderingContext2D,
  glow: CanvasRenderingContext2D,
  S: number,
  d: WeaponSkinDesign
) {
  for (const dec of d.decals) {
    const size = dec.size * S;
    const draw = async (ctx: CanvasRenderingContext2D, asGlow: boolean) => {
      ctx.save();
      ctx.globalAlpha = dec.opacity;
      ctx.translate(dec.x * S, (1 - dec.y) * S);
      ctx.rotate((dec.rotation * Math.PI) / 180);
      if (dec.imageUrl) {
        const img = await loadImage(stickerUrl(dec.imageUrl));
        if (img) {
          const aspect = img.naturalHeight / Math.max(1, img.naturalWidth);
          if (asGlow) {
            // Glow mask follows the sticker's alpha.
            const tmp = makeCanvas(256);
            const tctx = tmp.getContext('2d')!;
            tctx.drawImage(img, 0, 0, 256, 256);
            tctx.globalCompositeOperation = 'source-in';
            tctx.fillStyle = '#ffffff';
            tctx.fillRect(0, 0, 256, 256);
            ctx.drawImage(tmp, -size / 2, (-size * aspect) / 2, size, size * aspect);
          } else {
            ctx.drawImage(img, -size / 2, (-size * aspect) / 2, size, size * aspect);
          }
        }
      } else if (dec.text) {
        const fontPx = Math.max(8, size / Math.max(2, dec.text.length * 0.6));
        ctx.font = `900 ${fontPx}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (!asGlow) {
          ctx.lineWidth = fontPx * 0.12;
          ctx.strokeStyle = 'rgba(0,0,0,0.65)';
          ctx.strokeText(dec.text, 0, 0);
        }
        ctx.fillStyle = asGlow ? '#ffffff' : dec.color;
        ctx.fillText(dec.text, 0, 0);
      }
      ctx.restore();
    };
    await draw(color, false);
    if (dec.glow) await draw(glow, true);
  }
}

export type WeaponSkinTextures = {
  paint: THREE.CanvasTexture;
  paintGlow: THREE.CanvasTexture;
  decal: THREE.CanvasTexture;
  decalGlow: THREE.CanvasTexture;
  hasDecals: boolean;
  /** Raw paint canvas — used for 2D swatches in the editor. */
  paintCanvas: HTMLCanvasElement;
};

function toTexture(canvas: HTMLCanvasElement, srgb: boolean, repeat: boolean): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export async function generateWeaponSkinTextures(d: WeaponSkinDesign): Promise<WeaponSkinTextures> {
  const S = TEX_SIZE;
  const paint = makeCanvas(S);
  const pctx = paint.getContext('2d')!;
  drawBase(pctx, S, d);
  drawPattern(pctx, S, d);
  drawWear(pctx, S, d);

  const paintGlow = makeCanvas(512);
  const gctx = paintGlow.getContext('2d')!;
  gctx.fillStyle = '#000';
  gctx.fillRect(0, 0, 512, 512);
  if (d.pattern.glow && d.pattern.type !== 'none') drawPattern(gctx, 512, d, '#ffffff');

  const decal = makeCanvas(S);
  const decalGlow = makeCanvas(512);
  const dctx = decal.getContext('2d')!;
  const dgctx = decalGlow.getContext('2d')!;
  // Glow canvas is drawn at the decal canvas scale then downsampled.
  const dgBig = makeCanvas(S);
  const dgBigCtx = dgBig.getContext('2d')!;
  await drawDecals(dctx, dgBigCtx, S, d);
  dgctx.fillStyle = '#000';
  dgctx.fillRect(0, 0, 512, 512);
  dgctx.drawImage(dgBig, 0, 0, 512, 512);

  return {
    paint: toTexture(paint, true, true),
    paintGlow: toTexture(paintGlow, false, true),
    decal: toTexture(decal, true, false),
    decalGlow: toTexture(decalGlow, false, false),
    hasDecals: d.decals.length > 0,
    paintCanvas: paint,
  };
}

// Small LRU so the same skin on many players shares one set of textures.
const textureCache = new Map<string, Promise<WeaponSkinTextures>>();
const TEXTURE_CACHE_MAX = 24;

export function getWeaponSkinTextures(d: WeaponSkinDesign): Promise<WeaponSkinTextures> {
  const key = weaponSkinDesignKey(d);
  const hit = textureCache.get(key);
  if (hit) {
    textureCache.delete(key);
    textureCache.set(key, hit);
    return hit;
  }
  const p = generateWeaponSkinTextures(d);
  textureCache.set(key, p);
  while (textureCache.size > TEXTURE_CACHE_MAX) {
    const oldest = textureCache.keys().next().value as string;
    const old = textureCache.get(oldest);
    textureCache.delete(oldest);
    void old?.then((t) => {
      t.paint.dispose();
      t.paintGlow.dispose();
      t.decal.dispose();
      t.decalGlow.dispose();
    });
  }
  return p;
}

// ─── Shared animation clock ────────────────────────────────────────────────

const animatedUniforms = new Set<{ value: number }>();
let tickerRaf = 0;
function ensureTicker() {
  if (tickerRaf || typeof window === 'undefined') return;
  const tick = () => {
    if (animatedUniforms.size === 0) {
      tickerRaf = 0;
      return;
    }
    const t = performance.now() / 1000;
    for (const u of animatedUniforms) u.value = t;
    tickerRaf = requestAnimationFrame(tick);
  };
  tickerRaf = requestAnimationFrame(tick);
}

// ─── Shader patch ──────────────────────────────────────────────────────────

const VERT_PARS = /* glsl */ `
uniform mat4 uSkinRootFromObj;
varying vec3 vSkinRootPos;
varying vec3 vSkinRootNrm;
`;
const VERT_MAIN = /* glsl */ `
vSkinRootPos = (uSkinRootFromObj * vec4(position, 1.0)).xyz;
vSkinRootNrm = normalize(mat3(uSkinRootFromObj) * normal);
`;

const FRAG_PARS = /* glsl */ `
uniform sampler2D uSkinPaint;
uniform sampler2D uSkinPaintGlow;
uniform sampler2D uSkinDecal;
uniform sampler2D uSkinDecalGlow;
uniform float uSkinHasDecals;
uniform vec3 uSkinBoxMin;
uniform vec3 uSkinBoxSize;
uniform float uSkinTile;
uniform vec3 uSkinPartColor;
uniform float uSkinPartLum;
uniform float uSkinPreserve;
uniform float uSkinTime;
uniform float uSkinScroll;
uniform float uSkinHolo;
uniform float uSkinHoloSpeed;
uniform float uSkinHoloScale;
uniform float uSkinSparkle;
uniform float uSkinEnv;
uniform vec3 uSkinGlowColor;
uniform float uSkinGlow;
uniform float uSkinPulse;
varying vec3 vSkinRootPos;
varying vec3 vSkinRootNrm;

vec4 skinTri(sampler2D t, vec3 p, vec3 n) {
  vec3 w = pow(abs(n), vec3(4.0));
  w /= (w.x + w.y + w.z + 1e-5);
  return texture2D(t, p.zy) * w.x + texture2D(t, p.xz) * w.y + texture2D(t, p.xy) * w.z;
}
float skinHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
`;

const FRAG_MAP = /* glsl */ `
vec3 skinN = normalize(vSkinRootNrm);
vec3 skinP = vSkinRootPos / uSkinTile + vec3(uSkinTime * uSkinScroll, 0.0, 0.0);
vec4 skinPaint = skinTri(uSkinPaint, skinP, skinN);
// Keep the model's own part definition (wood vs metal vs grip) under the paint.
float skinPartLum = dot(uSkinPartColor, vec3(0.2126, 0.7152, 0.0722));
float skinPartF = clamp(skinPartLum / max(uSkinPartLum, 1e-4), 0.3, 1.6);
vec3 skinCol = skinPaint.rgb * mix(1.0, skinPartF, uSkinPreserve);
vec2 skinDecalUv = vec2(0.0);
float skinDecalSide = 0.0;
if (uSkinHasDecals > 0.5) {
  // Square, aspect-correct side projection centred on the weapon so stickers
  // keep their proportions on long thin guns.
  vec2 skinDecalCenter = uSkinBoxMin.xy + uSkinBoxSize.xy * 0.5;
  float skinDecalSpan = max(max(uSkinBoxSize.x, uSkinBoxSize.y), 1e-4);
  skinDecalUv = (vSkinRootPos.xy - skinDecalCenter) / skinDecalSpan + 0.5;
  // Mirror on the far side so stickers read correctly from both sides.
  if (skinN.z < 0.0) skinDecalUv.x = 1.0 - skinDecalUv.x;
  skinDecalSide = smoothstep(0.25, 0.55, abs(skinN.z));
  vec4 dc = texture2D(uSkinDecal, skinDecalUv);
  skinCol = mix(skinCol, dc.rgb, dc.a * skinDecalSide);
}
diffuseColor.rgb = skinCol;
`;

const FRAG_EMISSIVE = /* glsl */ `
{
  float skinGlowMask = skinTri(uSkinPaintGlow, skinP, skinN).r;
  if (uSkinHasDecals > 0.5) skinGlowMask = max(skinGlowMask, texture2D(uSkinDecalGlow, skinDecalUv).r * skinDecalSide);
  float skinPulse = uSkinPulse > 0.0 ? 0.6 + 0.4 * sin(uSkinTime * uSkinPulse * 3.14159) : 1.0;
  totalEmissiveRadiance += uSkinGlowColor * skinGlowMask * uSkinGlow * skinPulse;
}
`;

const FRAG_OUTPUT = /* glsl */ `
{
  vec3 skinV = normalize(vViewPosition);
  vec3 skinVN = normalize(normal);
  float skinNdV = abs(dot(skinVN, skinV));
  float skinFres = pow(1.0 - skinNdV, 2.0);
  // Procedural studio reflection — chrome/foil read as metal without an env map.
  if (uSkinEnv > 0.0) {
    vec3 skinR = reflect(skinV, skinVN);
    float sky = skinR.y * 0.5 + 0.5;
    vec3 env = mix(vec3(0.05, 0.06, 0.08), vec3(0.95, 0.97, 1.0), smoothstep(0.42, 0.8, sky));
    env += vec3(1.0) * smoothstep(0.02, 0.0, abs(skinR.y - 0.18)) * 0.8;
    outgoingLight += env * diffuseColor.rgb * uSkinEnv;
  }
  if (uSkinHolo > 0.0) {
    float h = dot(skinVN, vec3(0.7, 0.45, 0.25)) * 1.6 * uSkinHoloScale
      + dot(vSkinRootPos / uSkinTile, vec3(0.35, 0.55, 0.2)) * 0.45 * uSkinHoloScale
      + uSkinTime * uSkinHoloSpeed * 0.25;
    vec3 rainbow = 0.5 + 0.5 * cos(6.28318 * (fract(h) + vec3(0.0, 0.33, 0.67)));
    outgoingLight += rainbow * uSkinHolo * (0.3 + 0.7 * skinFres) * 0.8;
  }
  if (uSkinSparkle > 0.0) {
    vec3 cell = floor(vSkinRootPos / uSkinTile * 140.0);
    float rnd = skinHash(cell);
    float twinkle = fract(rnd * 41.0 + dot(skinVN, skinV) * 6.0 + uSkinTime * 0.35);
    float s = step(0.965, rnd) * smoothstep(0.85, 1.0, twinkle);
    outgoingLight += vec3(1.0, 0.97, 0.9) * s * uSkinSparkle * 2.5;
  }
}
`;

type SkinUniforms = Record<string, THREE.IUniform>;

function patchMaterial(mat: THREE.MeshPhysicalMaterial, uniforms: SkinUniforms) {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_MAIN}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <map_fragment>', FRAG_MAP)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${FRAG_EMISSIVE}`)
      .replace('#include <opaque_fragment>', `${FRAG_OUTPUT}\n#include <opaque_fragment>`);
  };
  // Distinct program per feature set; uniforms carry the per-skin values.
  mat.customProgramCacheKey = () => 'kilrun-weapon-skin-v1';
}

// ─── Apply / remove ────────────────────────────────────────────────────────

const ORIGINAL_KEY = 'weaponSkinOriginalMaterial';
const SKIN_MAT_KEY = 'isWeaponSkinDesignMaterial';

function disposeSkinMaterial(mesh: THREE.Mesh) {
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const m of mats) {
    if (m?.userData?.[SKIN_MAT_KEY]) {
      const u = m.userData.skinTimeUniform as { value: number } | undefined;
      if (u) animatedUniforms.delete(u);
      m.dispose();
    }
  }
}

/** Restore the meshes' original materials (undo a skin). */
export function removeWeaponSkinDesign(root: THREE.Object3D) {
  removeAddonModels(root);
  restoreMaterials(root);
}

function restoreMaterials(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const orig = mesh.userData[ORIGINAL_KEY] as THREE.Material | THREE.Material[] | undefined;
    if (!orig) return;
    disposeSkinMaterial(mesh);
    mesh.material = orig;
    delete mesh.userData[ORIGINAL_KEY];
  });
}

function materialBaseColor(m: THREE.Material): THREE.Color {
  const c = (m as THREE.MeshStandardMaterial).color;
  return c ? c.clone() : new THREE.Color(0.5, 0.5, 0.5);
}

/**
 * Paint `design` onto every mesh under `root` (the weapon's root object —
 * mapping space). Idempotent: re-applying replaces the previous skin; passing
 * `null` restores the original materials.
 */
export async function applyWeaponSkinDesign(
  root: THREE.Object3D,
  design: WeaponSkinDesign | null | undefined
): Promise<void> {
  if (!design) {
    removeWeaponSkinDesign(root);
    return;
  }
  if (design.paint === false) {
    restoreMaterials(root);
    addAddonModels(root, design.addons ?? []);
    return;
  }
  const textures = await getWeaponSkinTextures(design);
  const f = design.finish;
  // Off while painting and measuring, back on afterwards.
  removeAddonModels(root);

  root.updateMatrixWorld(true);
  const rootInv = root.matrixWorld.clone().invert();
  const meshes: Array<{ mesh: THREE.Mesh; rel: THREE.Matrix4 }> = [];
  const box = new THREE.Box3();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) return; // weapons are rigid
    const rel = rootInv.clone().multiply(mesh.matrixWorld);
    meshes.push({ mesh, rel });
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const gb = mesh.geometry.boundingBox!.clone().applyMatrix4(rel);
    box.union(gb);
  });
  if (!meshes.length || box.isEmpty()) return;
  const boxSize = box.getSize(new THREE.Vector3());

  // Average luminance of the original part colours → preserve-parts reference.
  let lumSum = 0;
  let lumN = 0;
  for (const { mesh } of meshes) {
    const orig = (mesh.userData[ORIGINAL_KEY] ?? mesh.material) as THREE.Material | THREE.Material[];
    for (const m of Array.isArray(orig) ? orig : [orig]) {
      const c = materialBaseColor(m);
      lumSum += 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
      lumN++;
    }
  }
  const avgLum = lumN ? lumSum / lumN : 0.5;
  const envStrength = f.metalness * (1 - f.roughness) * 0.9;
  const glowColor = new THREE.Color(f.glowColor);

  for (const { mesh, rel } of meshes) {
    if (!mesh.userData[ORIGINAL_KEY]) mesh.userData[ORIGINAL_KEY] = mesh.material;
    else disposeSkinMaterial(mesh);
    const orig = mesh.userData[ORIGINAL_KEY] as THREE.Material | THREE.Material[];
    const build = (src: THREE.Material) => {
      const timeU = { value: performance.now() / 1000 };
      const uniforms: SkinUniforms = {
        uSkinRootFromObj: { value: rel },
        uSkinPaint: { value: textures.paint },
        uSkinPaintGlow: { value: textures.paintGlow },
        uSkinDecal: { value: textures.decal },
        uSkinDecalGlow: { value: textures.decalGlow },
        uSkinHasDecals: { value: textures.hasDecals ? 1 : 0 },
        uSkinBoxMin: { value: box.min.clone() },
        uSkinBoxSize: { value: boxSize.clone() },
        uSkinTile: { value: design.tileSize },
        uSkinPartColor: { value: materialBaseColor(src) },
        uSkinPartLum: { value: avgLum },
        uSkinPreserve: { value: f.preserveParts },
        uSkinTime: timeU,
        uSkinScroll: { value: f.scroll * 0.25 },
        uSkinHolo: { value: f.holoStrength },
        uSkinHoloSpeed: { value: f.holoSpeed },
        uSkinHoloScale: { value: f.holoScale },
        uSkinSparkle: { value: f.sparkle },
        uSkinEnv: { value: envStrength },
        uSkinGlowColor: { value: glowColor },
        uSkinGlow: { value: f.glowIntensity },
        uSkinPulse: { value: f.pulse },
      };
      const mat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        metalness: f.metalness,
        roughness: f.roughness,
        clearcoat: f.type === 'gloss' || f.type === 'pearl' || f.type === 'foil' ? 0.8 : 0,
        clearcoatRoughness: 0.15,
        iridescence: f.iridescence,
        iridescenceIOR: 1.35,
        iridescenceThicknessRange: [120, 480],
        emissive: 0x000000,
        side: (src as THREE.MeshStandardMaterial).side ?? THREE.FrontSide,
      });
      // `map` must be set so three compiles the map_fragment path we replace.
      mat.map = textures.paint;
      mat.userData[SKIN_MAT_KEY] = true;
      mat.userData.skinTimeUniform = timeU;
      mat.userData.skinUniforms = uniforms;
      patchMaterial(mat, uniforms);
      const animated =
        f.holoStrength > 0 || f.sparkle > 0 || f.pulse > 0 || f.scroll !== 0;
      if (animated) {
        animatedUniforms.add(timeU);
        ensureTicker();
      }
      return mat;
    };
    mesh.material = Array.isArray(orig) ? orig.map(build) : build(orig);
  }
  addAddonModels(root, design.addons ?? []);
}

/** Convert a hit point (world) on a skinned weapon to sticker x/y (0..1). */
export function weaponSkinDecalPoint(
  root: THREE.Object3D,
  worldPoint: THREE.Vector3
): { x: number; y: number } | null {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const box = new THREE.Box3();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry || mesh.userData.addonPart) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    box.union(mesh.geometry.boundingBox!.clone().applyMatrix4(inv.clone().multiply(mesh.matrixWorld)));
  });
  if (box.isEmpty()) return null;
  // Must match the shader's square side projection (FRAG_MAP).
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const span = Math.max(size.x, size.y, 1e-4);
  const p = worldPoint.clone().applyMatrix4(inv);
  return {
    x: THREE.MathUtils.clamp((p.x - center.x) / span + 0.5, 0, 1),
    y: THREE.MathUtils.clamp((p.y - center.y) / span + 0.5, 0, 1),
  };
}
