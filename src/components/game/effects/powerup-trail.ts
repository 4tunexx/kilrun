import * as THREE from 'three';
import { getPowerupDef, type PowerupDef } from '@shared/powerups';

/**
 * Cosmetic power-up trails: a glowing stream of shaped particles left behind
 * a moving player. `TrailEmitter` is the pure math (a ring buffer of
 * particles); `PowerupTrails` draws one emitter per player with a point cloud.
 */

export interface TrailStyle {
  color: THREE.Color;
  color2: THREE.Color;
  shape: string;
  glow: number;
  length: number;
  size: number;
  /** How fast particles drift away from the body (1 = default). */
  speed: number;
  rainbow: boolean;
}

export function trailStyleOf(def: Pick<PowerupDef, 'params'> | undefined): TrailStyle | null {
  if (!def) return null;
  const p = def.params;
  const col = (v: unknown, fallback: string) => new THREE.Color(typeof v === 'string' && v ? v : fallback);
  const n = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  return {
    color: col(p.color, '#ffffff'),
    color2: col(p.color2, typeof p.color === 'string' ? p.color : '#ffffff'),
    shape: typeof p.shape === 'string' ? p.shape : 'ribbon',
    glow: n(p.glow, 0.6),
    length: n(p.length, 1),
    size: n(p.size, 1),
    speed: n(p.speed, 1),
    rainbow: n(p.rainbow, 0) > 0,
  };
}

export const TRAIL_MAX_PARTICLES = 80;
/** Metres moved before the next particle is dropped. */
export const TRAIL_SPACING = 0.18;
const BASE_LIFE = 0.9;
/** Metres behind the back anchor a particle is born, so it never starts inside the body. */
export const TRAIL_BACK_OFFSET = 0.28;
/** Metres per second a particle drifts further away from the body (at speed 1). */
export const TRAIL_DRIFT = 0.7;

/** Unit vector (x, z) pointing behind a body facing `yaw` (Three space: forward = sin, cos). */
export function behindOf(yaw: number): { x: number; z: number } {
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
}

export interface TrailParticle {
  x: number;
  y: number;
  z: number;
  age: number;
  life: number;
  seed: number;
  /** Which way is "away from the body" for this particle (x, z). */
  bx: number;
  bz: number;
}

export class TrailEmitter {
  readonly particles: TrailParticle[] = [];
  private last: { x: number; y: number; z: number } | null = null;
  private carried = 0;
  private yaw = 0;

  constructor(private readonly max = TRAIL_MAX_PARTICLES) {}

  /**
   * Advance by dt, dropping particles along the path of the back anchor. `yaw`
   * is the way the body faces; particles are born behind it, not on it.
   */
  update(x: number, y: number, z: number, dt: number, lengthMult: number, yaw = 0): void {
    this.yaw = yaw;
    for (const p of this.particles) p.age += dt;
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      if (this.particles[i]!.age >= this.particles[i]!.life) this.particles.splice(i, 1);
    }
    if (this.last) {
      const dx = x - this.last.x;
      const dy = y - this.last.y;
      const dz = z - this.last.z;
      const dist = Math.hypot(dx, dy, dz);
      // A teleport is not a streak across the map.
      if (dist > 6) {
        this.carried = 0;
      } else {
        this.carried += dist;
        while (this.carried >= TRAIL_SPACING) {
          this.carried -= TRAIL_SPACING;
          const t = dist > 0 ? 1 - this.carried / dist : 1;
          this.push(this.last.x + dx * t, this.last.y + dy * t, this.last.z + dz * t, lengthMult);
        }
      }
    }
    this.last = { x, y, z };
  }

  private push(x: number, y: number, z: number, lengthMult: number): void {
    if (this.particles.length >= this.max) this.particles.shift();
    const back = behindOf(this.yaw);
    this.particles.push({
      x: x + back.x * TRAIL_BACK_OFFSET,
      y,
      z: z + back.z * TRAIL_BACK_OFFSET,
      age: 0,
      life: BASE_LIFE * lengthMult,
      seed: Math.random(),
      bx: back.x,
      bz: back.z,
    });
  }

  clear(): void {
    this.particles.length = 0;
    this.last = null;
    this.carried = 0;
  }
}

function shapeTexture(shape: string): THREE.Texture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d')!;
  const c = size / 2;
  g.fillStyle = '#fff';
  g.strokeStyle = '#fff';
  const soft = (r: number) => {
    const grad = g.createRadialGradient(c, c, 0, c, c, r);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  };
  switch (shape) {
    case 'stars': {
      g.beginPath();
      for (let i = 0; i < 10; i += 1) {
        const r = i % 2 === 0 ? 28 : 11;
        const a = (Math.PI / 5) * i - Math.PI / 2;
        g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
      }
      g.closePath();
      g.fill();
      break;
    }
    case 'rings':
      g.lineWidth = 6;
      g.beginPath();
      g.arc(c, c, 24, 0, Math.PI * 2);
      g.stroke();
      break;
    case 'bubbles':
      g.lineWidth = 4;
      g.globalAlpha = 0.9;
      g.beginPath();
      g.arc(c, c, 22, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 0.25;
      g.fill();
      break;
    case 'hearts':
      g.beginPath();
      g.moveTo(c, c + 22);
      g.bezierCurveTo(c - 34, c - 2, c - 16, c - 28, c, c - 10);
      g.bezierCurveTo(c + 16, c - 28, c + 34, c - 2, c, c + 22);
      g.fill();
      break;
    case 'flames':
      g.beginPath();
      g.moveTo(c, 6);
      g.bezierCurveTo(c + 26, c - 4, c + 24, c + 26, c, c + 28);
      g.bezierCurveTo(c - 24, c + 26, c - 26, c - 4, c, 6);
      g.fill();
      break;
    case 'sparks':
      g.fillRect(c - 2, 6, 4, size - 12);
      g.fillRect(6, c - 2, size - 12, 4);
      soft(14);
      break;
    default:
      soft(30);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vAlpha = aAlpha;
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * (300.0 / max(0.5, -mv.z));
    gl_Position = projectionMatrix * mv;
  }
`;
const FRAG = /* glsl */ `
  uniform sampler2D map;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vec4 t = texture2D(map, gl_PointCoord);
    gl_FragColor = vec4(vColor, t.a * vAlpha);
  }
`;

export class TrailView {
  readonly emitter = new TrailEmitter();
  readonly points: THREE.Points;
  private readonly geo = new THREE.BufferGeometry();
  private readonly pos = new Float32Array(TRAIL_MAX_PARTICLES * 3);
  private readonly col = new Float32Array(TRAIL_MAX_PARTICLES * 3);
  private readonly alpha = new Float32Array(TRAIL_MAX_PARTICLES);
  private readonly size = new Float32Array(TRAIL_MAX_PARTICLES);
  private readonly material: THREE.ShaderMaterial;
  private readonly tmp = new THREE.Color();
  private clock = 0;

  constructor(readonly slug: string, public style: TrailStyle) {
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3));
    this.geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    this.material = new THREE.ShaderMaterial({
      uniforms: { map: { value: shapeTexture(style.shape) } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(this.geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  /** Restyle live (the admin preview): a new shape swaps the texture, the rest applies next frame. */
  setStyle(style: TrailStyle): void {
    if (style.shape !== this.style.shape) {
      const old = this.material.uniforms.map!.value as THREE.Texture;
      this.material.uniforms.map!.value = shapeTexture(style.shape);
      old.dispose();
    }
    this.style = style;
  }

  update(x: number, y: number, z: number, yaw: number, dt: number): void {
    this.clock += dt;
    this.emitter.update(x, y, z, dt, this.style.length, yaw);
    const ps = this.emitter.particles;
    const s = this.style;
    for (let i = 0; i < TRAIL_MAX_PARTICLES; i += 1) {
      const p = ps[i];
      if (!p) {
        this.alpha[i] = 0;
        continue;
      }
      const k = p.age / p.life;
      // Drifts further from the back as it ages; the anchor is already at mid-back height.
      const drift = p.age * TRAIL_DRIFT * s.speed;
      this.pos[i * 3] = p.x + p.bx * drift;
      this.pos[i * 3 + 1] = p.y + (s.shape === 'bubbles' || s.shape === 'hearts' ? k * 0.5 : -k * 0.12);
      this.pos[i * 3 + 2] = p.z + p.bz * drift;
      if (s.rainbow) this.tmp.setHSL((this.clock * 0.6 + p.seed * 0.3 + k * 0.4) % 1, 1, 0.55);
      else this.tmp.copy(s.color).lerp(s.color2, k);
      this.col[i * 3] = this.tmp.r;
      this.col[i * 3 + 1] = this.tmp.g;
      this.col[i * 3 + 2] = this.tmp.b;
      this.alpha[i] = (1 - k) * (0.45 + s.glow * 0.55);
      this.size[i] = (0.1 + s.glow * 0.1) * s.size * (1 - k * 0.5) * (s.shape === 'rings' ? 1 + k * 1.2 : 1);
    }
    for (const name of ['position', 'aColor', 'aAlpha', 'aSize']) {
      (this.geo.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true;
    }
    this.geo.setDrawRange(0, ps.length);
  }

  dispose(): void {
    this.geo.dispose();
    (this.material.uniforms.map!.value as THREE.Texture).dispose();
    this.material.dispose();
  }
}

/** One trail per player, created and removed as their equipped trail changes. */
export class PowerupTrails {
  private readonly views = new Map<string, TrailView>();

  constructor(private readonly scene: THREE.Scene) {}

  /**
   * Call every frame per player. `anchor` is the world position of the middle
   * of their back, `yaw` the way the body faces (Three Y rotation). An empty
   * `trailSlug` removes the trail.
   */
  update(
    sessionId: string,
    trailSlug: string | undefined,
    anchor: THREE.Vector3,
    yaw: number,
    dt: number,
    hidden = false
  ): void {
    let view = this.views.get(sessionId);
    if (!trailSlug || hidden) {
      if (view) {
        this.scene.remove(view.points);
        view.dispose();
        this.views.delete(sessionId);
      }
      return;
    }
    if (view && view.slug !== trailSlug) {
      this.scene.remove(view.points);
      view.dispose();
      this.views.delete(sessionId);
      view = undefined;
    }
    if (!view) {
      const style = trailStyleOf(getPowerupDef(trailSlug));
      if (!style) return;
      view = new TrailView(trailSlug, style);
      this.views.set(sessionId, view);
      this.scene.add(view.points);
    }
    view.update(anchor.x, anchor.y, anchor.z, yaw, dt);
  }

  remove(sessionId: string): void {
    this.update(sessionId, undefined, new THREE.Vector3(), 0, 0);
  }

  dispose(): void {
    for (const id of [...this.views.keys()]) this.remove(id);
  }
}
