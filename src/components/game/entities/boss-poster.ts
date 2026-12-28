/**
 * The torn paper poster that slams in behind a boss during its introduction:
 * black ink, a ripped sheet in the boss's colour, comic dots and brush strokes.
 */
import * as THREE from 'three';

const W = 1024;
const H = 576;

/** Same tears every time for the same seed. */
function random(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function tornSheet(ctx: CanvasRenderingContext2D, rnd: () => number, top: number, bottom: number, slope: number) {
  ctx.beginPath();
  for (let x = -20; x <= W + 20; x += 14) ctx.lineTo(x, top + (x / W) * slope + (rnd() - 0.5) * 16);
  for (let x = W + 20; x >= -20; x -= 14) ctx.lineTo(x, bottom + (x / W) * slope + (rnd() - 0.5) * 20);
  ctx.closePath();
}

function paint(ctx: CanvasRenderingContext2D, color: number) {
  const rnd = random(color + 7);
  const base = new THREE.Color(color);
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);
  // Dark boss colours still make a bright sheet.
  const tone = (l: number) => `#${new THREE.Color().setHSL(hsl.h, Math.max(0.35, hsl.s * 0.8), l).getHexString()}`;
  ctx.fillStyle = '#08080c';
  ctx.fillRect(0, 0, W, H);
  // The white of the ripped paper shows round the edge.
  tornSheet(ctx, random(color + 1), 74, H - 92, -46);
  ctx.fillStyle = '#efe9dc';
  ctx.fill();
  tornSheet(ctx, random(color + 2), 84, H - 104, -46);
  ctx.save();
  ctx.clip();
  const sheet = ctx.createLinearGradient(0, 0, W, 0);
  sheet.addColorStop(0, tone(0.52));
  sheet.addColorStop(1, tone(0.36));
  ctx.fillStyle = sheet;
  ctx.fillRect(0, 0, W, H);
  // Rays from behind the boss.
  ctx.fillStyle = tone(0.6);
  ctx.globalAlpha = 0.45;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(W * 0.66, H * 0.5);
    ctx.lineTo(W * 0.66 + Math.cos(a) * 1200, H * 0.5 + Math.sin(a) * 1200);
    ctx.lineTo(W * 0.66 + Math.cos(a + 0.2) * 1200, H * 0.5 + Math.sin(a + 0.2) * 1200);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Printed dots, growing towards the bottom.
  ctx.fillStyle = tone(0.24);
  for (let y = H * 0.45; y < H; y += 15) {
    for (let x = (Math.round(y / 15) % 2) * 8; x < W; x += 16) {
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0, ((y - H * 0.45) / H) * 11), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  // Dry brush strokes and flecks of ink.
  ctx.strokeStyle = ctx.fillStyle = '#08080c';
  for (let i = 0; i < 26; i++) {
    const x = rnd() * W;
    const y = i % 2 ? 60 + rnd() * 50 : H - 60 - rnd() * 60;
    ctx.lineWidth = 2 + rnd() * 7;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 90 + rnd() * 240, y - 10 - rnd() * 14);
    ctx.stroke();
  }
  for (let i = 0; i < 90; i++) {
    ctx.beginPath();
    ctx.arc(rnd() * W, rnd() * H, rnd() * rnd() * 9, 0, Math.PI * 2);
    ctx.fill();
  }
}

export class BossPoster {
  /** Drawn over the whole world, and under the boss (see POSTER_ORDER). */
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private painted = -1;

  constructor() {
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ fog: false, depthFunc: THREE.AlwaysDepth })
    );
    this.mesh.name = 'boss-poster';
    this.mesh.renderOrder = POSTER_ORDER;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** `show` 0..1 slides it in from the side; it always fills the view of `lens` just behind the boss. */
  place(lens: THREE.PerspectiveCamera, distance: number, color: number, show: number) {
    this.mesh.visible = show > 0;
    if (!this.mesh.visible) return;
    if (color !== this.painted) {
      this.painted = color;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (ctx) paint(ctx, color);
      this.mesh.material.map?.dispose();
      this.mesh.material.map = new THREE.CanvasTexture(canvas);
      this.mesh.material.map.colorSpace = THREE.SRGBColorSpace;
      this.mesh.material.needsUpdate = true;
    }
    const tall = 2 * distance * Math.tan(THREE.MathUtils.degToRad(lens.fov) / 2) * 1.12;
    const wide = tall * Math.max(lens.aspect, 1);
    this.mesh.scale.set(wide, tall, 1);
    this.mesh.quaternion.copy(lens.quaternion);
    this.mesh.position.set((1 - show) * wide * 1.1, 0, -distance).applyQuaternion(lens.quaternion).add(lens.position);
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
  }
}

/** World, then the poster over it, then the boss. */
export const POSTER_ORDER = 500;
export const POSED_BOSS_ORDER = 501;
