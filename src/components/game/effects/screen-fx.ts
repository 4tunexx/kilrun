/**
 * What lands on the camera: rain, melting snow, mist, and the spit and
 * splatter of a close fight. It sticks, runs slowly down and fades. One small
 * canvas over the picture, untouched while there is nothing on the glass.
 */
export type SplatKind = 'acid' | 'goo' | 'blood' | 'water';

export interface LensWeather {
  /** 0–1: how much of each reaches the glass. */
  rain: number;
  snow: number;
  mist: number;
}

interface Look {
  fill: string;
  shine: string;
  ink: string;
  alpha: number;
  /** Seconds on the glass. */
  life: number;
  /** Screen heights a second. */
  run: number;
}

const LOOKS: Record<SplatKind, Look> = {
  acid: { fill: '#8bdc26', shine: '#e8ffb0', ink: '#16300a', alpha: 0.88, life: 4.2, run: 0.055 },
  goo: { fill: '#5f9c4c', shine: '#cdeeb4', ink: '#12240e', alpha: 0.85, life: 3.6, run: 0.045 },
  blood: { fill: '#b8141f', shine: '#ff8a80', ink: '#2c0407', alpha: 0.75, life: 3, run: 0.05 },
  water: { fill: 'rgba(200,226,245,0.20)', shine: 'rgba(255,255,255,0.85)', ink: 'rgba(8,16,28,0.5)', alpha: 0.9, life: 2.6, run: 0.12 },
};

export interface Blob {
  kind: SplatKind;
  /** Of the screen's height, from the middle for x and from the top for y. */
  x: number;
  y: number;
  /** Where it landed: the run it leaves starts here. */
  from: number;
  r: number;
  life: number;
  max: number;
  /** How far it leans while it runs. */
  wander: number;
  seed: number;
  /** Bumps of the edge, one radius each. */
  edge: number[];
  /** A flake lies still while it melts. */
  flake: boolean;
}

const MAX_BLOBS = 90;
/** Longest side of the canvas: it is soft stuff close to the eye, so it need not be sharp. */
const MAX_WIDTH = 1280;

/** How a blob runs: it holds on first, then goes in fits and starts. 0–1 of its full speed. */
export function runSpeed(age: number, seed: number): number {
  const loose = Math.min(1, Math.max(0, (age - 0.35) / 0.9));
  return loose * (0.35 + 0.65 * Math.max(0, Math.sin(age * 2.3 + seed * 20)));
}

export const fadeOf = (b: Pick<Blob, 'life' | 'max'>): number => Math.min(1, Math.max(0, b.life / (b.max * 0.45)));

export class ScreenFx {
  readonly blobs: Blob[] = [];
  /** The player's own setting, 0 (off) to 1. */
  strength = 1;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private dirty = false;
  private haze = 0;
  private owed = { rain: 0, snow: 0, mist: 0 };

  constructor(private host: HTMLElement | null, private random: () => number = Math.random) {
    if (!host) return;
    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('aria-hidden', 'true');
    Object.assign(this.canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '40', display: 'none' });
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
  }

  private aspect() {
    return this.host ? this.host.clientWidth / Math.max(1, this.host.clientHeight) : 16 / 9;
  }

  private put(kind: SplatKind, r: number, x: number, y: number, flake = false) {
    if (this.blobs.length >= MAX_BLOBS) this.blobs.shift();
    const look = LOOKS[kind];
    const life = look.life * (0.75 + this.random() * 0.5);
    this.blobs.push({
      kind, x, y, from: y, r, life, max: life, flake,
      wander: this.random() - 0.5,
      seed: this.random(),
      edge: Array.from({ length: 9 }, () => (kind === 'water' ? 0.9 + this.random() * 0.2 : 0.72 + this.random() * 0.56)),
    });
  }

  private anywhere(): [number, number] {
    return [(this.random() - 0.5) * this.aspect(), this.random() * 0.85];
  }

  /**
   * Something hits the glass. `amount` 0–1 is how much of it; `side` −1…1 is
   * where it came from, left to right.
   */
  splat(kind: SplatKind, amount: number, side = 0) {
    const much = Math.min(1, Math.max(0, amount)) * this.strength;
    if (much <= 0.02) return;
    const a = this.aspect();
    const count = Math.round(2 + much * 5);
    for (let i = 0; i < count; i += 1) {
      // Kept off the middle, so the aim stays clear.
      const angle = this.random() * Math.PI * 2;
      const out = 0.24 + this.random() * 0.32;
      const x = Math.cos(angle) * out * Math.max(1, a * 0.85) + side * a * 0.2;
      const y = 0.46 + Math.sin(angle) * out;
      const r = (0.018 + this.random() * 0.055) * (0.55 + much * 0.7);
      this.put(kind, r, x, y);
      const specks = Math.round(this.random() * 3);
      for (let k = 0; k < specks; k += 1) {
        const t = this.random() * Math.PI * 2;
        this.put(kind, r * (0.14 + this.random() * 0.2), x + Math.cos(t) * r * 1.9, y + Math.sin(t) * r * 1.9);
      }
    }
  }

  /** Call every frame. `weather` is what falls on the camera right now. */
  update(dt: number, weather?: LensWeather) {
    const step = Math.min(0.1, Math.max(0, dt));
    const s = this.strength;
    const fall = (key: keyof LensWeather, perSecond: number, drop: () => void) => {
      this.owed[key] += Math.min(1, weather?.[key] ?? 0) * perSecond * s * step;
      while (this.owed[key] >= 1) {
        this.owed[key] -= 1;
        drop();
      }
    };
    fall('rain', 15, () => this.put('water', 0.005 + this.random() ** 2 * 0.02, ...this.anywhere()));
    fall('snow', 5, () => this.put('water', 0.008 + this.random() * 0.012, ...this.anywhere(), true));
    fall('mist', 3, () => this.put('water', 0.003 + this.random() * 0.006, ...this.anywhere()));
    const haze = Math.min(1, weather?.mist ?? 0) * s;
    this.haze += (haze - this.haze) * Math.min(1, step * 0.8);

    for (let i = this.blobs.length - 1; i >= 0; i -= 1) {
      const b = this.blobs[i]!;
      b.life -= step;
      if (b.life <= 0 || b.y - b.r > 1.1) {
        this.blobs.splice(i, 1);
        continue;
      }
      const age = b.max - b.life;
      if (b.flake && age < b.max * 0.4) continue;
      // Heavy ones run faster; specks stay put.
      const speed = LOOKS[b.kind].run * runSpeed(age, b.seed) * Math.min(2.2, b.r / 0.014);
      b.y += speed * step;
      b.x += b.wander * speed * step * 0.35;
    }
    this.draw();
  }

  clear() {
    this.blobs.length = 0;
    this.haze = 0;
  }

  private draw() {
    const { canvas, ctx, host } = this;
    if (!canvas || !ctx || !host) return;
    if (!this.blobs.length && this.haze < 0.01) {
      if (this.dirty) {
        canvas.style.display = 'none';
        this.dirty = false;
      }
      return;
    }
    if (!this.dirty) canvas.style.display = 'block';
    this.dirty = true;
    const scale = Math.min(1, MAX_WIDTH / Math.max(1, host.clientWidth));
    const w = Math.max(1, Math.round(host.clientWidth * scale));
    const h = Math.max(1, Math.round(host.clientHeight * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.clearRect(0, 0, w, h);
    if (this.haze >= 0.01) {
      const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.42, w / 2, h / 2, Math.hypot(w, h) * 0.56);
      g.addColorStop(0, 'rgba(214,228,238,0)');
      g.addColorStop(1, `rgba(214,228,238,${(this.haze * 0.5).toFixed(3)})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    for (const b of this.blobs) this.drawBlob(ctx, b, w, h);
    ctx.globalAlpha = 1;
  }

  private drawBlob(ctx: CanvasRenderingContext2D, b: Blob, w: number, h: number) {
    const look = LOOKS[b.kind];
    const x = w / 2 + b.x * h;
    const y = b.y * h;
    const r = b.r * h;
    const top = b.from * h;
    ctx.globalAlpha = look.alpha * fadeOf(b);
    if (b.flake && b.max - b.life < b.max * 0.4) {
      ctx.fillStyle = 'rgba(245,250,255,0.85)';
      this.outline(ctx, b, x, y, r, 0);
      ctx.fill();
      return;
    }
    const ran = y - top;
    ctx.beginPath();
    if (ran > r * 0.6) {
      // The run behind it, thin where it is oldest.
      const x0 = x - b.wander * ran * 0.35;
      // Drawn the same way round as the blob, or the two would cut a hole where they meet.
      ctx.moveTo(x0 + r * 0.14, top);
      ctx.quadraticCurveTo(x + r * 0.3, y - ran * 0.45, x + r * 0.62, y);
      ctx.lineTo(x - r * 0.62, y);
      ctx.quadraticCurveTo(x - r * 0.3, y - ran * 0.45, x0 - r * 0.14, top);
      ctx.closePath();
    }
    this.outline(ctx, b, x, y, r, Math.min(0.5, ran / Math.max(1, r) / 8), false);
    const line = b.kind === 'water' ? Math.max(0.75, r * 0.1) : Math.max(1.5, Math.min(h * 0.005, r * 0.22));
    ctx.strokeStyle = look.ink;
    ctx.lineJoin = 'round';
    ctx.lineWidth = line * 2;
    // Outline first and fill on top, so the run and the blob read as one shape.
    if (b.kind !== 'water') ctx.stroke();
    else {
      ctx.lineWidth = line;
      ctx.stroke();
    }
    ctx.fillStyle = look.fill;
    ctx.fill();
    if (r > 2.5) {
      ctx.fillStyle = look.shine;
      ctx.beginPath();
      ctx.ellipse(x - r * 0.32, y - r * 0.3, r * 0.26, r * 0.15, -0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** The blob's own lumpy edge, stretched as it runs. */
  private outline(ctx: CanvasRenderingContext2D, b: Blob, x: number, y: number, r: number, stretch: number, begin = true) {
    if (begin) ctx.beginPath();
    const n = b.edge.length;
    const at = (i: number): [number, number] => {
      const k = ((i % n) + n) % n;
      const t = (k / n) * Math.PI * 2 + b.seed * 6;
      const e = b.edge[k]!;
      return [x + Math.cos(t) * r * e * (1 - stretch * 0.4), y + Math.sin(t) * r * e * (1 + stretch)];
    };
    const mid = (a: [number, number], c: [number, number]): [number, number] => [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
    ctx.moveTo(...mid(at(-1), at(0)));
    for (let i = 0; i < n; i += 1) ctx.quadraticCurveTo(...at(i), ...mid(at(i), at(i + 1)));
    ctx.closePath();
  }

  dispose() {
    this.canvas?.remove();
    this.clear();
  }
}
