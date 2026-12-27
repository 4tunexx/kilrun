/**
 * Horde boss effects: red floor warnings, falling fireballs, spat acid and what
 * they leave behind, plus the slam, charge, summon, arrival and death of a boss.
 * Visual only; the server decides what hurts.
 */
import * as THREE from 'three';
import { parseBossLook } from '@shared/horde-config';
import type { NetObstacleState } from '../net/types';

export interface BossZoneMessage {
  /** 'rope': an enemy climbing from the "from" point up to z. */
  kind: 'fire' | 'acid' | 'slam' | 'rope';
  x: number;
  y: number;
  z: number;
  radius: number;
  delayMs: number;
  fromX: number;
  fromY: number;
  fromZ: number;
}

const WARN = 0xef1f2d;
const FIRE = [0xffd27a, 0xff7a1f, 0xd9300b];
const ACID = [0xd8ff7a, 0x86d61f, 0x3f8f0e];
const DUST = [0x6b5f52, 0x4f4740, 0x39332e];
const MAX_SPARKS = 900;
const SHAKE_REACH = 22;

/** A fixed pool of dots; the oldest is reused when it is full. */
class Sparks {
  readonly points: THREE.Points;
  private readonly pos = new Float32Array(MAX_SPARKS * 3);
  private readonly col = new Float32Array(MAX_SPARKS * 3);
  private readonly vel = new Float32Array(MAX_SPARKS * 3);
  private readonly life = new Float32Array(MAX_SPARKS);
  private readonly gravity = new Float32Array(MAX_SPARKS);
  private readonly floor = new Float32Array(MAX_SPARKS);
  private next = 0;
  private readonly colour = new THREE.Color();

  constructor(size: number, additive: boolean, map: THREE.Texture | null) {
    const geometry = new THREE.BufferGeometry();
    this.pos.fill(-9999);
    geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        size, map, vertexColors: true, transparent: true, depthWrite: false,
        opacity: additive ? 0.95 : 0.45,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      })
    );
    this.points.frustumCulled = false;
  }

  emit(at: THREE.Vector3, velocity: THREE.Vector3, colour: number, life: number, gravity: number, floor: number) {
    const i = this.next;
    this.next = (this.next + 1) % MAX_SPARKS;
    at.toArray(this.pos, i * 3);
    velocity.toArray(this.vel, i * 3);
    this.colour.setHex(colour).toArray(this.col, i * 3);
    this.life[i] = life;
    this.gravity[i] = gravity;
    this.floor[i] = floor;
  }

  update(dt: number) {
    for (let i = 0; i < MAX_SPARKS; i++) {
      if (this.life[i]! <= 0) continue;
      this.life[i]! -= dt;
      const j = i * 3;
      if (this.life[i]! <= 0) {
        this.pos[j + 1] = -9999;
        continue;
      }
      this.vel[j + 1]! -= this.gravity[i]! * dt;
      for (let k = 0; k < 3; k++) this.pos[j + k]! += this.vel[j + k]! * dt;
      if (this.pos[j + 1]! < this.floor[i]!) {
        this.pos[j + 1] = this.floor[i]!;
        this.vel[j] = this.vel[j + 1] = this.vel[j + 2] = 0;
      }
    }
    this.points.geometry.attributes.position!.needsUpdate = true;
    this.points.geometry.attributes.color!.needsUpdate = true;
  }

  dispose() {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}

/** A short-lived shape that grows and fades. */
interface Flare {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  from: number;
  to: number;
  opacity: number;
}

interface Zone {
  msg: BossZoneMessage;
  age: number;
  group: THREE.Group;
  edge: THREE.Mesh;
  fill: THREE.Mesh;
  shot: THREE.Group;
}

interface Watched {
  power: string;
  colour: number;
  at: THREE.Vector3;
  height: number;
}

/** A soft round dot, so sparks are not squares. */
function dotTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.45, 'rgba(255,255,255,0.8)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

export class BossZoneLayer {
  private readonly root = new THREE.Group();
  private readonly ring = new THREE.RingGeometry(0.9, 1, 48);
  private readonly disc = new THREE.CircleGeometry(1, 48);
  private readonly ball = new THREE.SphereGeometry(1, 14, 10);
  private readonly beam = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true);
  private readonly dot = dotTexture();
  private readonly glow = new Sparks(0.18, true, this.dot);
  private readonly dust = new Sparks(0.32, false, this.dot);
  private zones: Zone[] = [];
  private flares: Flare[] = [];
  private bosses = new Map<string, Watched>();
  private readonly viewer = new THREE.Vector3();
  private shake = 0;
  private clock = 0;

  constructor(scene: THREE.Scene) {
    this.root.name = 'boss-zones';
    this.root.add(this.glow.points, this.dust.points);
    scene.add(this.root);
  }

  /** Strongest camera shake since the last call. */
  consumeShake(): number {
    const s = this.shake;
    this.shake = 0;
    return s;
  }

  private jolt(at: THREE.Vector3, strength: number) {
    const near = 1 - at.distanceTo(this.viewer) / SHAKE_REACH;
    if (near > 0) this.shake = Math.max(this.shake, strength * near);
  }

  private material(colour: number, opacity: number, additive = false) {
    return new THREE.MeshBasicMaterial({
      color: colour, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
  }

  private flare(
    geometry: THREE.BufferGeometry, at: THREE.Vector3, colour: number, from: number, to: number, life: number,
    opacity = 0.8, additive = true
  ) {
    const mesh = new THREE.Mesh(geometry, this.material(colour, opacity, additive));
    mesh.position.copy(at);
    if (geometry === this.ring || geometry === this.disc) mesh.rotation.x = -Math.PI / 2;
    mesh.scale.setScalar(from);
    this.root.add(mesh);
    const flare = { mesh, age: 0, life, from, to, opacity };
    this.flares.push(flare);
    return flare;
  }

  /** Sparks thrown out from a point. */
  private burst(
    pool: Sparks, at: THREE.Vector3, colours: number[], count: number, spread: number, lift: number,
    life: number, gravity: number
  ) {
    const v = new THREE.Vector3();
    const p = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = spread * (0.3 + Math.random() * 0.7);
      v.set(Math.cos(a) * s, lift * (0.2 + Math.random()), Math.sin(a) * s);
      p.copy(at);
      p.y += 0.15;
      pool.emit(p, v, colours[i % colours.length]!, life * (0.5 + Math.random() * 0.5), gravity, at.y + 0.04);
    }
  }

  private explode(at: THREE.Vector3, radius: number) {
    this.flare(this.ball, at, FIRE[0]!, radius * 0.25, radius * 0.9, 0.22, 0.95);
    this.flare(this.ball, at, FIRE[1]!, radius * 0.3, radius * 1.15, 0.45, 0.55);
    this.flare(this.ring, at, FIRE[1]!, radius * 0.4, radius * 1.7, 0.5, 0.9);
    this.flare(this.disc, at, 0x120804, radius * 0.95, radius, 3.5, 0.55, false);
    this.burst(this.glow, at, FIRE, 46, radius * 3.2, 6, 0.9, 13);
    this.burst(this.dust, at, [0x3a3230, 0x55484a], 16, radius * 0.9, 2.2, 1.3, -0.6);
    this.jolt(at, 0.09);
  }

  private splash(at: THREE.Vector3, radius: number) {
    this.flare(this.ring, at, ACID[0]!, radius * 0.3, radius * 1.5, 0.35, 0.9);
    // The puddle shrinks away quickly: only the landing hurts.
    this.flare(this.disc, at, ACID[2]!, radius, radius * 0.7, 1.4, 0.75, false);
    this.burst(this.glow, at, ACID, 34, radius * 2.6, 4.5, 0.8, 16);
    this.jolt(at, 0.03);
  }

  /** A rope hung from the ledge for as long as the climb takes. */
  private rope(msg: BossZoneMessage) {
    const tall = msg.z - msg.fromZ + 0.9;
    if (tall <= 0) return;
    const at = new THREE.Vector3(msg.fromY, msg.fromZ + tall / 2, msg.fromX);
    const rope = this.flare(this.beam, at, 0xb08a52, 0.06, 0.06, msg.delayMs / 1000 + 0.6, 1, false);
    rope.mesh.userData.tall = tall;
  }

  add(msg: BossZoneMessage) {
    if (msg.kind === 'rope') return this.rope(msg);
    const group = new THREE.Group();
    // Same swizzle as toThree(): sim (x, y, z) -> three (y, z, x).
    group.position.set(msg.y, msg.z + 0.07, msg.x);
    const edge = new THREE.Mesh(this.ring, this.material(WARN, 0.95));
    const fill = new THREE.Mesh(this.disc, this.material(WARN, 0.3));
    for (const m of [edge, fill]) {
      m.rotation.x = -Math.PI / 2;
      m.scale.setScalar(msg.radius);
      group.add(m);
    }
    // A landing mark has nothing flying at it: the boss itself is on the way.
    const colours = msg.kind === 'acid' ? ACID : FIRE;
    const size = msg.kind === 'fire' ? 0.42 : 0.26;
    const core = new THREE.Mesh(this.ball, this.material(colours[0]!, 1));
    core.scale.setScalar(size);
    const halo = new THREE.Mesh(this.ball, this.material(colours[1]!, 0.45, true));
    halo.scale.setScalar(size * 1.9);
    const shot = new THREE.Group();
    shot.add(core, halo);
    shot.visible = false;
    this.root.add(group, shot);
    this.zones.push({ msg, age: 0, group, edge, fill, shot });
  }

  /** Follow the bosses themselves: arrival, slam landing, charge dust, summoning and death. */
  watch(obstacles: Iterable<NetObstacleState>) {
    const seen = new Set<string>();
    for (const o of obstacles) {
      if (o.monsterKind !== 'boss') continue;
      seen.add(o.id);
      const at = new THREE.Vector3(o.y, (o.z ?? 0) + 0.06, o.x);
      const power = o.power ?? '';
      let boss = this.bosses.get(o.id);
      if (!boss) {
        const colour = parseBossLook(o.bossLook)?.color ?? 0x7e22ce;
        boss = { power, colour, at: at.clone(), height: o.height || 3 };
        this.bosses.set(o.id, boss);
        this.arrive(boss);
      }
      if ((boss.power === 'slam' && power !== 'slam') || (boss.power === 'leap' && power !== 'leap')) this.slam(at);
      if (power === 'roar') {
        if (boss.power !== 'roar') this.flare(this.ring, at, 0xef1f2d, 6, 0.8, 1.1, 0.8);
        this.burst(this.glow, at, [boss.colour, 0xef1f2d], 2, 2.2, 5, 0.8, -2);
        this.jolt(at, 0.035);
      }
      if (power === 'summon' && boss.power !== 'summon') {
        for (const size of [3, 4.5]) this.flare(this.ring, at, boss.colour, 0.5, size, 0.9, 0.95);
        this.burst(this.glow, at, [boss.colour, 0xffffff], 40, 2, 5, 1.2, -1);
      }
      if (power === 'charge' && at.distanceToSquared(boss.at) > 0.001) {
        this.burst(this.dust, at, DUST, 1, 1.4, 1.2, 0.6, 1);
      }
      if (power === 'enraged' && Math.random() < 0.35) {
        this.burst(this.glow, at, [0xff2a2a, 0xff7a1f], 2, 0.9, 3.5, 0.8, -1);
      }
      boss.power = power;
      boss.at.copy(at);
    }
    for (const [id, boss] of this.bosses) {
      if (seen.has(id)) continue;
      this.bosses.delete(id);
      this.fall(boss);
    }
  }

  private arrive(boss: Watched) {
    const column = this.flare(this.beam, boss.at, boss.colour, 1.1, 0.05, 0.7, 0.45);
    column.mesh.position.y += 9;
    column.mesh.userData.tall = 18;
    this.flare(this.ring, boss.at, boss.colour, 0.5, 7, 0.9, 0.9);
    this.burst(this.dust, boss.at, DUST, 30, 6, 2, 1.1, 3);
    this.jolt(boss.at, 0.12);
  }

  private slam(at: THREE.Vector3) {
    this.flare(this.ring, at, 0xfbbf24, 0.8, 5.5, 0.4, 1);
    this.flare(this.ring, at, 0xffffff, 0.4, 4, 0.3, 0.7);
    this.flare(this.disc, at, 0x0d0a08, 2.2, 2.4, 3, 0.4, false);
    this.burst(this.dust, at, DUST, 34, 11, 2, 0.7, 6);
    this.burst(this.glow, at, [0xfbbf24, 0xc98a1e], 18, 7, 6, 0.55, 18);
    this.jolt(at, 0.18);
  }

  private fall(boss: Watched) {
    const chest = boss.at.clone();
    chest.y += boss.height * 0.55;
    this.flare(this.ball, chest, 0xffffff, 0.4, 3, 0.3, 0.9);
    this.flare(this.ball, chest, boss.colour, 0.8, 5, 0.8, 0.6);
    this.flare(this.ring, boss.at, boss.colour, 1, 10, 1.1, 0.9);
    this.burst(this.glow, chest, [boss.colour, 0xffffff, 0xfbbf24], 130, 9, 9, 1.8, 11);
    this.burst(this.dust, boss.at, DUST, 30, 4, 2.5, 1.6, 0.5);
    this.jolt(boss.at, 0.2);
  }

  update(dt: number, viewer: THREE.Vector3) {
    this.viewer.copy(viewer);
    this.clock += dt;
    this.zones = this.zones.filter((zone) => this.tickZone(zone, dt));
    this.flares = this.flares.filter((f) => {
      f.age += dt;
      const t = f.age / f.life;
      const material = f.mesh.material as THREE.MeshBasicMaterial;
      if (t >= 1) {
        this.root.remove(f.mesh);
        material.dispose();
        return false;
      }
      const size = f.from + (f.to - f.from) * (1 - (1 - t) ** 3);
      const tall = f.mesh.userData.tall as number | undefined;
      if (tall) f.mesh.scale.set(size, tall, size);
      else f.mesh.scale.setScalar(size);
      // Hold, then fade over the last part of its life.
      material.opacity = f.opacity * Math.min(1, (1 - t) * 1.8);
      return true;
    });
    this.glow.update(dt);
    this.dust.update(dt);
  }

  private tickZone(zone: Zone, dt: number): boolean {
    const { msg, group, edge, fill, shot } = zone;
    zone.age += dt * 1000;
    const t = zone.age / msg.delayMs;
    const at = group.position;
    if (t >= 1) {
      this.drop(zone);
      if (msg.kind === 'fire') this.explode(at, msg.radius);
      else if (msg.kind === 'acid') this.splash(at, msg.radius);
      return false;
    }
    fill.scale.setScalar(msg.radius * Math.max(0.05, t));
    // The warning pulses faster as time runs out.
    const pulse = 0.5 + 0.5 * Math.sin(this.clock * (8 + t * 22));
    (edge.material as THREE.MeshBasicMaterial).opacity = 0.6 + 0.4 * pulse;
    (fill.material as THREE.MeshBasicMaterial).opacity = 0.2 + 0.25 * t;
    if (msg.kind === 'slam') {
      shot.visible = false;
    } else if (msg.kind === 'acid') {
      // Lobbed from the boss's mouth in an arc.
      const lerp = (a: number, b: number) => a + (b - a) * t;
      shot.position.set(lerp(msg.fromY, msg.y), lerp(msg.fromZ, msg.z) + Math.sin(t * Math.PI) * 3, lerp(msg.fromX, msg.x));
      shot.visible = true;
    } else {
      shot.position.set(msg.y, msg.z + (1 - t) * 14, msg.x);
      shot.visible = t > 0.35;
    }
    if (shot.visible) {
      const colours = msg.kind === 'fire' ? FIRE : ACID;
      const trail = new THREE.Vector3((Math.random() - 0.5) * 0.8, msg.kind === 'fire' ? 2 : -1, (Math.random() - 0.5) * 0.8);
      for (let i = 0; i < 2; i++) {
        this.glow.emit(shot.position, trail, colours[1 + i]!, 0.35, msg.kind === 'fire' ? -2 : 9, msg.z);
      }
    }
    return true;
  }

  private drop(zone: Zone) {
    this.root.remove(zone.group, zone.shot);
    for (const obj of [zone.edge, zone.fill, ...zone.shot.children]) {
      ((obj as THREE.Mesh).material as THREE.Material).dispose();
    }
  }

  destroy() {
    for (const zone of this.zones) this.drop(zone);
    for (const f of this.flares) (f.mesh.material as THREE.Material).dispose();
    this.zones = [];
    this.flares = [];
    this.bosses.clear();
    this.glow.dispose();
    this.dust.dispose();
    this.dot?.dispose();
    for (const g of [this.ring, this.disc, this.ball, this.beam]) g.dispose();
    this.root.removeFromParent();
  }
}
