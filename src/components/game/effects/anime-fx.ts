/**
 * Comic impacts in the world: jagged bursts, speed slashes, flying shards, smoke
 * puffs and the odd "BAM!". Solid shapes (no glow), so the ink pass outlines them
 * like everything else. Shared by every mode and by Play Test.
 */
import * as THREE from 'three';

type Art = 'burst' | 'flare' | 'slash' | 'shard' | 'puff' | 'ring' | 'streak';

interface Live {
  sprite: THREE.Sprite;
  age: number;
  life: number;
  size: number;
  /** Width against height. */
  wide: number;
  velocity?: THREE.Vector3;
  gravity?: number;
  spin: number;
  /** Shape of its life: `pop` snaps open and shrinks, `grow` spreads and thins out. */
  how: 'pop' | 'grow' | 'fly' | 'word';
}

const MAX_LIVE = 90;
const SIZE = 256;

const textures = new Map<string, THREE.Texture | null>();

function draw(key: string, paint: (c: CanvasRenderingContext2D) => void): THREE.Texture | null {
  if (textures.has(key)) return textures.get(key)!;
  let texture: THREE.Texture | null = null;
  const ctx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (ctx) {
    ctx.canvas.width = ctx.canvas.height = SIZE;
    ctx.translate(SIZE / 2, SIZE / 2);
    ctx.lineJoin = 'miter';
    paint(ctx);
    texture = new THREE.CanvasTexture(ctx.canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
  }
  textures.set(key, texture);
  return texture;
}

/** Fixed "random" so a shape looks hand drawn but is the same every time. */
const wobble = (n: number) => (Math.sin(n * 127.1) * 43758.5453) % 1;

function star(c: CanvasRenderingContext2D, points: number, outer: number, inner: number, seed: number) {
  c.beginPath();
  for (let i = 0; i < points * 2; i += 1) {
    const a = (i / (points * 2)) * Math.PI * 2;
    const r = i % 2 ? inner * (0.85 + 0.3 * Math.abs(wobble(seed + i))) : outer * (0.62 + 0.38 * Math.abs(wobble(seed * 3 + i)));
    c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  c.closePath();
}

function art(kind: Art, color: string, seed: number): THREE.Texture | null {
  return draw(`${kind}|${color}|${seed}`, (c) => {
    const fill = (style: string) => {
      c.fillStyle = style;
      c.fill();
    };
    if (kind === 'burst') {
      star(c, 11, 124, 62, seed + 1);
      fill('#0b0a10');
      star(c, 11, 108, 54, seed + 1);
      fill(color);
      star(c, 9, 74, 38, seed + 2);
      fill('#ffe45c');
      star(c, 8, 46, 24, seed + 3);
      fill('#ffffff');
    } else if (kind === 'flare') {
      // Barrel flash: a few long points and a hot middle.
      star(c, 5, 124, 34, seed + 5);
      fill('#ff8a1f');
      star(c, 5, 92, 26, seed + 5);
      fill('#ffe45c');
      star(c, 5, 54, 16, seed + 5);
      fill('#ffffff');
    } else if (kind === 'slash') {
      const crescent = (r: number, bite: number) => {
        c.beginPath();
        c.arc(0, 40, r, Math.PI * 1.08, Math.PI * 1.92);
        c.arc(0, 40 + bite, r * 0.98, Math.PI * 1.9, Math.PI * 1.1, true);
        c.closePath();
      };
      crescent(122, 46);
      fill('#0b0a10');
      crescent(116, 34);
      fill(color);
      crescent(112, 18);
      fill('#ffffff');
    } else if (kind === 'shard' || kind === 'streak') {
      const w = kind === 'shard' ? 58 : 20;
      c.beginPath();
      c.moveTo(0, -122);
      c.lineTo(w, 60);
      c.lineTo(-w * 0.6, 118);
      c.closePath();
      fill(kind === 'streak' ? '#ffffff' : color);
      if (kind === 'streak') {
        c.lineWidth = 6;
        c.strokeStyle = color;
        c.stroke();
      }
    } else if (kind === 'puff') {
      const cloud = (grow: number, dy: number) => {
        c.beginPath();
        for (const [x, y, r] of [[-48, 18, 46], [0, -22, 58], [50, 14, 48], [4, 34, 50]] as const) {
          c.moveTo(x + r + grow, y + dy);
          c.arc(x, y + dy, r + grow, 0, Math.PI * 2);
        }
      };
      cloud(8, 0);
      fill('#0b0a10');
      cloud(0, 0);
      fill('#aeb6c8');
      cloud(-10, -8);
      fill(color);
    } else {
      // A shock ring broken like a brush stroke.
      c.lineWidth = 15;
      c.strokeStyle = color;
      for (let i = 0; i < 5; i += 1) {
        const from = (i / 5) * Math.PI * 2 + Math.abs(wobble(seed + i)) * 0.4;
        c.beginPath();
        c.arc(0, 0, 110, from, from + 0.95);
        c.stroke();
      }
    }
  });
}

function word(text: string, color: string): THREE.Texture | null {
  return draw(`word|${text}|${color}`, (c) => {
    c.rotate(-0.12);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'italic 900 92px Impact, "Arial Black", sans-serif';
    const fit = Math.min(1, 220 / c.measureText(text).width);
    c.scale(fit, fit * 1.15);
    c.lineJoin = 'round';
    c.lineWidth = 34;
    c.strokeStyle = '#0b0a10';
    c.strokeText(text, 0, 0);
    c.lineWidth = 8;
    c.strokeStyle = '#ffffff';
    c.strokeText(text, 0, 0);
    c.fillStyle = color;
    c.fillText(text, 0, 0);
  });
}

export const HIT_WORDS = { melee: ['BAM!', 'WHAM!', 'SMACK!'], shot: ['CRACK!', 'BANG!', 'POW!'], kill: ['K.O.!', 'BOOM!', 'SMASH!'] } as const;

/** 0..1 from the damage of a hit: a rifle bullet is small, a sniper or shotgun close up is full. */
export function hitPower(damage: number): number {
  return Math.min(1, Math.max(0.12, damage / 80));
}

export interface HitLook {
  damage: number;
  melee?: boolean;
  /** Head shot or finishing blow. */
  strong?: boolean;
  color?: string;
}

export class AnimeFx {
  private live: Live[] = [];
  private free: THREE.Sprite[] = [];
  private n = 0;
  private lastWordAt = -Infinity;
  private clock = 0;
  readonly group = new THREE.Group();

  constructor(scene: THREE.Object3D) {
    this.group.name = 'anime_fx';
    this.group.userData.skipBloom = true;
    scene.add(this.group);
  }

  get count(): number {
    return this.live.length;
  }

  /** A blow that landed on a body. */
  hit(at: THREE.Vector3, look: HitLook) {
    const power = look.strong ? Math.max(0.7, hitPower(look.damage)) : hitPower(look.damage);
    const color = look.color ?? (look.melee ? '#ff3b5c' : '#ff7a1a');
    const size = (look.melee ? 0.6 : 0.34) + power * 0.75;
    this.put(art('burst', color, this.n % 3), at, { size, life: 0.15 + power * 0.07, how: 'pop' });
    if (look.melee) this.put(art('slash', color, 0), at, { size: size * 1.9, life: 0.2, how: 'pop' });
    if (power > 0.45) this.put(art('ring', '#ffffff', this.n % 2), at, { size: size * 1.5, life: 0.22, how: 'grow' });
    this.shards(at, color, 2 + Math.round(power * 5), 2.5 + power * 3.5);
    if (power >= 0.55) this.say(at, look.melee ? 'melee' : 'shot', color, 0.55 + power * 0.25);
  }

  /** The last blow. */
  kill(at: THREE.Vector3, color: string, combo: number) {
    const power = Math.min(5, Math.max(1, combo));
    this.put(art('burst', color, 1), at, { size: 1.35 + power * 0.14, life: 0.26, how: 'pop' });
    this.put(art('ring', '#ffffff', 0), at, { size: 1.6 + power * 0.16, life: 0.24, how: 'grow' });
    for (let i = 0; i < 9; i += 1) {
      const a = (i / 9) * Math.PI * 2 + Math.random() * 0.5;
      const dir = new THREE.Vector3(Math.cos(a), 0.2 + Math.random() * 0.8, Math.sin(a));
      this.put(art('puff', '#ffffff', 0), at, { size: 0.3 + Math.random() * 0.22, life: 0.42 + Math.random() * 0.18, how: 'fly', velocity: dir.multiplyScalar(2.2 + Math.random() * 1.4), spin: 1.5 });
    }
    this.shards(at, color, 9 + power, 6.5);
    this.say(at, 'kill', color, 0.95, true);
  }

  /** A bullet or blade meeting the world. */
  wall(at: THREE.Vector3, back: THREE.Vector3, size = 1) {
    this.put(art('burst', '#ffb02e', this.n % 3), at.clone().addScaledVector(back, 0.05), { size: 0.24 * size, life: 0.1, how: 'pop' });
    this.put(art('puff', '#ffffff', 0), at.clone().addScaledVector(back, 0.08), {
      size: 0.17 * size, life: 0.3, how: 'fly', velocity: back.clone().multiplyScalar(0.9).setY(back.y * 0.9 + 0.5), spin: 1,
    });
    this.shards(at, '#ffd98a', 2, 2.6, back);
  }

  muzzle(at: THREE.Vector3, direction: THREE.Vector3, size = 1) {
    if (!(size > 0)) return;
    const front = at.clone().addScaledVector(direction, 0.07 * size);
    this.put(art('flare', '#ff8a1f', this.n % 3), front, { size: 0.3 * size, life: 0.055, how: 'pop' });
  }

  /** A body taking damage, seen by everyone. */
  hurt(at: THREE.Vector3, damage: number) {
    const power = hitPower(damage);
    this.put(art('burst', '#ff2e4d', this.n % 3), at, { size: 0.3 + power * 0.45, life: 0.15, how: 'pop' });
    this.shards(at, '#ff2e4d', 2 + Math.round(power * 3), 3);
  }

  /** A power going off: a burst of its colour with its own word. */
  power(at: THREE.Vector3, color: string, text: string) {
    this.put(art('burst', color, this.n % 3), at, { size: 1.5, life: 0.22, how: 'pop' });
    this.put(art('ring', '#ffffff', 0), at, { size: 1.9, life: 0.26, how: 'grow' });
    this.shards(at, color, 9, 5.5);
    if (text) this.put(word(text, color), at.clone().add(new THREE.Vector3(0, 0.75, 0)), { size: 0.95, life: 0.75, how: 'word', velocity: new THREE.Vector3(0, 0.6, 0), spin: 0 });
  }

  /** Feet hitting the ground hard, or pushing off. */
  puff(at: THREE.Vector3, strength = 1) {
    const n = 4 + Math.round(Math.min(2, strength) * 2);
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2;
      this.put(art('puff', '#ffffff', 0), at.clone().setY(at.y + 0.1), {
        size: 0.13 + strength * 0.05, life: 0.3, how: 'fly', velocity: new THREE.Vector3(Math.cos(a) * 1.8, 0.35, Math.sin(a) * 1.8).multiplyScalar(0.6 + strength * 0.4), spin: 1,
      });
    }
  }

  private say(at: THREE.Vector3, kind: keyof typeof HIT_WORDS, color: string, size: number, always = false) {
    // Now and then, or it turns into noise.
    if (!always && this.clock - this.lastWordAt < 0.9) return;
    this.lastWordAt = this.clock;
    const list = HIT_WORDS[kind];
    const text = list[Math.floor(Math.random() * list.length)]!;
    const side = Math.random() < 0.5 ? -1 : 1;
    this.put(word(text, color), at.clone().add(new THREE.Vector3(side * 0.25, 0.55, 0)), {
      size, life: 0.62, how: 'word', velocity: new THREE.Vector3(side * 0.25, 0.7, 0), spin: 0,
    });
  }

  private shards(at: THREE.Vector3, color: string, n: number, speed: number, along?: THREE.Vector3) {
    for (let i = 0; i < n; i += 1) {
      const dir = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 1.3 - 0.2, Math.random() * 2 - 1).normalize();
      if (along) dir.multiplyScalar(0.6).add(along);
      this.put(art(i % 3 === 2 ? 'streak' : 'shard', color, 0), at, {
        size: 0.12 + Math.random() * 0.1, life: 0.28 + Math.random() * 0.2, how: 'fly', velocity: dir.multiplyScalar(speed * (0.5 + Math.random() * 0.6)), gravity: 11, spin: 14,
      });
    }
  }

  private put(map: THREE.Texture | null, at: THREE.Vector3, o: Pick<Live, 'size' | 'life' | 'how'> & Partial<Live>) {
    this.n += 1;
    if (this.live.length >= MAX_LIVE) this.drop(this.live.shift()!);
    // Cut out, not see-through: solid shapes get their black outline from the ink pass.
    const sprite = this.free.pop() ?? new THREE.Sprite(new THREE.SpriteMaterial({ alphaTest: 0.5, transparent: false, fog: false, toneMapped: false }));
    const material = sprite.material;
    if (material.map !== map) {
      const had = !!material.map;
      material.map = map;
      if (had !== !!map) material.needsUpdate = true;
    }
    material.rotation = o.how === 'word' ? 0 : Math.random() * Math.PI * 2;
    sprite.position.copy(at);
    sprite.scale.setScalar(o.size * 0.5);
    this.group.add(sprite);
    this.live.push({ sprite, age: 0, wide: 1, spin: 0, ...o });
  }

  update(dt: number) {
    this.clock += dt;
    this.live = this.live.filter((e) => {
      e.age += dt;
      const t = e.age / e.life;
      if (t >= 1) {
        this.drop(e);
        return false;
      }
      let k: number;
      if (e.how === 'pop') k = t < 0.3 ? 0.55 + (t / 0.3) * 0.6 : 1.15 * (1 - ((t - 0.3) / 0.7) ** 2);
      else if (e.how === 'grow') k = 0.35 + 0.9 * (1 - (1 - t) ** 2);
      else if (e.how === 'word') k = t < 0.16 ? 1.9 - (t / 0.16) * 0.9 : t > 0.78 ? 1 - (t - 0.78) / 0.22 : 1;
      else k = 1 - t * t;
      e.sprite.scale.setScalar(Math.max(0.001, e.size * k));
      if (e.velocity) {
        if (e.gravity) e.velocity.y -= e.gravity * dt;
        else e.velocity.multiplyScalar(Math.max(0, 1 - dt * 3.5));
        e.sprite.position.addScaledVector(e.velocity, dt);
      }
      if (e.spin) e.sprite.material.rotation += e.spin * dt;
      return true;
    });
  }

  private drop(e: Live) {
    e.sprite.removeFromParent();
    this.free.push(e.sprite);
  }

  dispose() {
    for (const e of this.live) this.drop(e);
    for (const s of this.free) s.material.dispose();
    this.live = [];
    this.free = [];
    this.group.removeFromParent();
  }
}
