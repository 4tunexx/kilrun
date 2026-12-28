/**
 * Visuals for shop power-ups (Rocket Boots, Shield Cell, Frost Nova, Blink,
 * Medkit, Second Wind and every timed buff).
 *
 * Driven only by the synced state: `powerups` (running buff -> ends at) and
 * `powerupCooldowns` (slug -> usable again at). A cooldown stamp that moves
 * forward means that instant power was just used; a buff that appears or
 * leaves is a start / finish. So local player, remote players and Play Test
 * all look the same. The look comes from the effect and its params, so
 * admin-made powers get fitting visuals too.
 */
import * as THREE from 'three';
import { getPowerupDef, powerupKind, type PowerupDef } from '@shared/powerups';
import { playSound } from './soundboard';
import { BOX_GEO, DISC_GEO, PUFF_GEO, RING_GEO, SPHERE_GEO, easeOut, glowMat } from './power-fx';

import { FxLights, type LentLight } from './fx-lights';

export interface PowerupFxState {
  powerups?: { forEach(cb: (v: number, k: string) => void): void };
  powerupCooldowns?: { forEach(cb: (v: number, k: string) => void): void };
}

type Emit = 'rise' | 'fall' | 'orbit' | 'streak' | 'foot' | 'spike' | 'suck';
interface Style {
  key: string;
  color: number;
  emit: Emit;
  /** Particles per second. */
  rate: number;
  shell?: number;
  radius?: number;
  /** Visual size multiplier (admin "Effect size"). */
  scale?: number;
}

/** Authored look of a power (its params), with stock defaults. */
export function lookOf(def: Pick<PowerupDef, 'params'>): { color: number | null; intensity: number; size: number } {
  const p = def.params as Record<string, number | string>;
  const hex = typeof p.fxColor === 'string' && /^#[0-9a-f]{6}$/i.test(p.fxColor) ? parseInt(p.fxColor.slice(1), 16) : null;
  const i = Number(p.fxIntensity);
  const z = Number(p.fxSize);
  return {
    color: hex,
    intensity: Number.isFinite(i) ? Math.max(0, i) : 1,
    size: Number.isFinite(z) && z > 0 ? z : 1,
  };
}

interface Transient {
  object: THREE.Object3D;
  age: number;
  life: number;
  tick: (t: number, dt: number) => void;
  dispose: () => void;
}

interface Actor {
  buffs: Map<string, number>;
  cooldowns: Map<string, number>;
  lastPos: THREE.Vector3;
  vel: THREE.Vector3;
  styles: Map<string, Style>;
  shells: Map<string, THREE.Mesh>;
  fields: Map<string, THREE.Mesh>;
  carry: Map<string, number>;
  /** Running launch trail: emits flames at the feet until this time (s). */
  thrustUntil: number;
  shieldShell?: THREE.Mesh;
  time: number;
}

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  life: number;
  size: number;
  /** Orbit/suck parameters. */
  center?: THREE.Vector3;
  angle?: number;
  radius?: number;
  gravity: number;
}

const col = (hex: string | number | undefined, fallback: number) => {
  if (typeof hex === 'string' && /^#[0-9a-f]{6}$/i.test(hex)) return parseInt(hex.slice(1), 16);
  return fallback;
};

/** What a timed buff should look like, from the numbers it actually changes. */
export function buffStyles(def: PowerupDef): Style[] {
  const p = def.params as Record<string, number>;
  const out: Style[] = [];
  const add = (s: Style) => out.push(s);
  if ((p.speedMult ?? 1) > 1) add({ key: 'speed', color: 0x58e6ff, emit: 'streak', rate: 26, shell: 0 });
  if ((p.jumpMult ?? 1) > 1) add({ key: 'jump', color: 0x7dff6a, emit: 'foot', rate: 5 });
  if ((p.gravityMult ?? 1) < 1) add({ key: 'grav', color: 0xb58cff, emit: 'orbit', rate: 9 });
  if (p.fallImmune) add({ key: 'feather', color: 0xf4f7ff, emit: 'fall', rate: 10 });
  if ((p.airJumps ?? 0) > 0) add({ key: 'air', color: 0xbff6ff, emit: 'foot', rate: 4 });
  if (p.freeEnergy) add({ key: 'energy', color: 0x39d2ff, emit: 'rise', rate: 14 });
  if ((p.damageMult ?? 1) > 1) add({ key: 'dmg', color: 0xff4a1c, emit: 'rise', rate: 30, shell: 0.12 });
  if ((p.damageTakenMult ?? 1) < 1) add({ key: 'armor', color: 0x8fb4d6, emit: 'orbit', rate: 5, shell: 0.16 });
  if ((p.regenPerSec ?? 0) > 0) add({ key: 'regen', color: 0x5dff8a, emit: 'rise', rate: 7 });
  if ((p.reflect ?? 0) > 0) add({ key: 'thorns', color: 0xff9a3a, emit: 'spike', rate: 0, shell: 0.0 });
  if ((p.slowRadius ?? 0) > 0) add({ key: 'slow', color: 0x7aa2ff, emit: 'orbit', rate: 6, radius: p.slowRadius });
  if ((p.lifesteal ?? 0) > 0) add({ key: 'vamp', color: 0xd01040, emit: 'suck', rate: 12, shell: 0.08 });
  if (p.invisible) add({ key: 'cloak', color: 0xa9b8ff, emit: 'rise', rate: 4 });
  if (!out.length) add({ key: 'generic', color: 0xffd34a, emit: 'rise', rate: 8, shell: 0.1 });
  const look = lookOf(def);
  if (look.intensity <= 0) return [];
  return out.map((st) => ({
    ...st,
    color: look.color ?? st.color,
    rate: st.rate * look.intensity,
    shell: st.shell ? Math.min(0.5, st.shell * look.intensity) : st.shell,
    radius: st.radius ? st.radius * look.size : st.radius,
    scale: look.size,
  }));
}

const INSTANT_SOUNDS: Partial<Record<PowerupDef['effect'], string>> = {
  heal: 'powerup_heal',
  shield: 'powerup_shield',
  energy: 'powerup_energy',
  launch: 'powerup_launch',
  nova: 'powerup_nova',
  teleport: 'powerup_blink',
};

/** Quieter with distance; no listener means it is your own. */
function hear(key: string, at: THREE.Vector3, listener?: THREE.Vector3 | null) {
  const volume = listener ? 1 - at.distanceTo(listener) / 30 : 1;
  if (volume > 0.05) playSound(key, { volume });
}

export class PowerupFx {
  private readonly scene: THREE.Scene;
  /** Look of the power being played right now. */
  private look: { color: number | null; intensity: number; size: number } = { color: null, intensity: 1, size: 1 };
  private lc(base: number): number {
    return this.look.color ?? base;
  }
  private readonly actors = new Map<string, Actor>();
  private readonly active: Transient[] = [];
  private readonly parts: Particle[] = [];
  private readonly mats = new Map<number, THREE.MeshBasicMaterial>();
  private readonly shellMats = new Map<number, THREE.MeshBasicMaterial>();
  private shake = 0;

  private readonly lights: FxLights;

  constructor(scene: THREE.Scene, private readonly onCast?: (at: THREE.Vector3, color: string, word: string) => void) {
    this.scene = scene;
    this.lights = new FxLights(scene);
  }

  private cast(at: THREE.Vector3, base: number, word: string) {
    this.onCast?.(at.clone().setY(at.y + 1.1), `#${new THREE.Color(this.lc(base)).getHexString()}`, word);
  }

  /** Frost around somebody who is slowed: call now and then while it lasts. */
  chill(pos: THREE.Vector3) {
    for (let i = 0; i < 2; i += 1) {
      const mesh = this.makeParticleMesh(0xbfeaff, 'puff');
      const a = Math.random() * Math.PI * 2;
      mesh.position.set(pos.x + Math.cos(a) * 0.45, pos.y + 0.3 + Math.random() * 1.1, pos.z + Math.sin(a) * 0.45);
      this.scene.add(mesh);
      this.parts.push({ mesh, vel: new THREE.Vector3(0, -0.5, 0), age: 0, life: 0.7, size: 0.06 + Math.random() * 0.05, gravity: 0 });
    }
  }

  consumeShake(): number {
    const s = this.shake;
    this.shake = 0;
    return s;
  }

  /** `shieldHp` shows a lasting bubble while a Shield Cell still soaks damage. */
  trackActor(id: string, state: PowerupFxState | undefined, pos: THREE.Vector3, opts: { shieldHp?: number; alive?: boolean; listener?: THREE.Vector3 | null } = {}) {
    if (!state) return;
    const now = Date.now();
    const buffs = new Map<string, number>();
    state.powerups?.forEach((until, slug) => {
      if (until > now) buffs.set(slug, until);
    });
    const cooldowns = new Map<string, number>();
    state.powerupCooldowns?.forEach((until, slug) => cooldowns.set(slug, until));

    let a = this.actors.get(id);
    if (!a) {
      a = {
        buffs,
        cooldowns,
        lastPos: pos.clone(),
        vel: new THREE.Vector3(),
        styles: new Map(),
        shells: new Map(),
        fields: new Map(),
        carry: new Map(),
        thrustUntil: 0,
        time: 0,
      };
      this.actors.set(id, a);
      for (const slug of buffs.keys()) {
        const d = getPowerupDef(slug);
        if (d) this.addBuff(a, d, pos, false);
      }
      return;
    }
    if (opts.alive === false) {
      this.clearBuffs(a);
      a.buffs = buffs;
      a.cooldowns = cooldowns;
      a.lastPos.copy(pos);
      return;
    }

    // Instants: a cooldown stamp that moved forward = just used.
    for (const [slug, until] of cooldowns) {
      const before = a.cooldowns.get(slug) ?? 0;
      if (until > before && until > now + 400 && before < now) {
        const def = getPowerupDef(slug);
        if (def && powerupKind(def) === 'instant') {
          this.fireInstant(a, def, pos);
          hear(INSTANT_SOUNDS[def.effect] ?? 'powerup_buff', pos, opts.listener);
        }
      }
    }
    // Buffs that started / finished.
    for (const slug of buffs.keys()) {
      if (a.buffs.has(slug)) continue;
      const d = getPowerupDef(slug);
      if (d) {
        this.addBuff(a, d, pos, true);
        hear('powerup_buff', pos, opts.listener);
      }
    }
    for (const slug of a.buffs.keys()) if (!buffs.has(slug)) {
      this.removeBuff(a, slug, pos);
      hear('powerup_end', pos, opts.listener);
    }

    // Velocity for streaks.
    if (a.lastPos.distanceToSquared(pos) < 25) {
      a.vel.copy(pos).sub(a.lastPos);
    } else a.vel.set(0, 0, 0);
    a.buffs = buffs;
    a.cooldowns = cooldowns;
    a.lastPos.copy(pos);
    this.syncShield(a, pos, (opts.shieldHp ?? 0) > 0);
  }

  // ── Editor previews (the admin panel draws unsaved drafts) ──────────

  private actorFor(id: string, pos: THREE.Vector3): Actor {
    let a = this.actors.get(id);
    if (!a) {
      a = {
        buffs: new Map(),
        cooldowns: new Map(),
        lastPos: pos.clone(),
        vel: new THREE.Vector3(),
        styles: new Map(),
        shells: new Map(),
        fields: new Map(),
        carry: new Map(),
        thrustUntil: 0,
        time: 0,
      };
      this.actors.set(id, a);
    }
    return a;
  }

  /** Where the previewed character is now (call every frame). */
  previewMove(id: string, pos: THREE.Vector3, vel?: THREE.Vector3) {
    const a = this.actorFor(id, pos);
    if (vel) a.vel.copy(vel);
    a.lastPos.copy(pos);
  }

  /** Use `def` once: an instant fires, a timed buff starts and keeps running until previewStop. */
  previewPlay(id: string, def: PowerupDef, pos: THREE.Vector3) {
    const a = this.actorFor(id, pos);
    a.lastPos.copy(pos);
    if (powerupKind(def) === 'timed') {
      this.previewStop(id, def, pos);
      this.addBuff(a, def, pos, true);
      a.buffs.set(def.slug, Date.now() + 60_000);
    } else if (def.effect !== 'trail') {
      this.fireInstant(a, def, pos);
    }
  }

  previewStop(id: string, def: PowerupDef, pos: THREE.Vector3) {
    const a = this.actors.get(id);
    if (!a || !a.buffs.has(def.slug)) return;
    a.buffs.delete(def.slug);
    this.removeBuff(a, def.slug, pos);
  }

  pruneActors(keep: Iterable<string>) {
    const alive = new Set(keep);
    for (const [id, a] of this.actors) {
      if (alive.has(id)) continue;
      this.clearBuffs(a);
      this.clearShield(a);
      this.actors.delete(id);
    }
  }

  update(dt: number) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const fx = this.active[i];
      fx.age += dt;
      const t = Math.min(1, fx.age / fx.life);
      fx.tick(t, dt);
      if (t >= 1) {
        fx.object.removeFromParent();
        fx.dispose();
        this.active.splice(i, 1);
      }
    }
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.age += dt;
      const t = p.age / p.life;
      if (t >= 1) {
        p.mesh.removeFromParent();
        this.parts.splice(i, 1);
        continue;
      }
      if (p.center && p.angle !== undefined && p.radius !== undefined) {
        p.angle += dt * 2.4;
        p.mesh.position.set(
          p.center.x + Math.cos(p.angle) * p.radius,
          p.mesh.position.y + p.vel.y * dt,
          p.center.z + Math.sin(p.angle) * p.radius
        );
      } else {
        p.vel.y -= p.gravity * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
      }
      p.mesh.scale.setScalar(Math.max(0.001, p.size * (1 - t * t)));
    }
    const now = Date.now();
    for (const a of this.actors.values()) {
      a.time += dt;
      this.emitBuffs(a, dt);
      if (a.thrustUntil > a.time) this.emitThrust(a, dt);
      for (const [key, shell] of a.shells) {
        const style = a.styles.get(key);
        if (!style) continue;
        shell.position.set(a.lastPos.x, a.lastPos.y + 0.95, a.lastPos.z);
        const pulse = 1 + Math.sin(a.time * 7 + key.length) * 0.05;
        const sc = style.scale ?? 1;
        shell.scale.set(0.62 * pulse * sc, 1.08 * pulse * sc, 0.62 * pulse * sc);
        shell.rotation.y += dt * 1.5;
      }
      for (const [, field] of a.fields) {
        field.position.set(a.lastPos.x, a.lastPos.y + 0.06, a.lastPos.z);
        const m = field.material as THREE.MeshBasicMaterial;
        m.opacity = 0.16 + Math.sin(a.time * 3) * 0.05;
      }
      if (a.shieldShell) {
        a.shieldShell.position.set(a.lastPos.x, a.lastPos.y + 0.95, a.lastPos.z);
        a.shieldShell.rotation.y += dt * 0.8;
        (a.shieldShell.material as THREE.MeshBasicMaterial).opacity = 0.16 + Math.sin(now / 240) * 0.04;
      }
    }
  }

  dispose() {
    for (const fx of this.active) {
      fx.object.removeFromParent();
      fx.dispose();
    }
    this.active.length = 0;
    for (const p of this.parts) p.mesh.removeFromParent();
    this.parts.length = 0;
    for (const a of this.actors.values()) {
      this.clearBuffs(a);
      this.clearShield(a);
    }
    this.actors.clear();
    this.lights.dispose();
    this.mats.forEach((m) => m.dispose());
    this.shellMats.forEach((m) => m.dispose());
    this.mats.clear();
    this.shellMats.clear();
  }

  // ── Instants ──────────────────────────────────────────────────────────

  private fireInstant(a: Actor, def: PowerupDef, pos: THREE.Vector3) {
    const p = def.params as Record<string, number>;
    this.look = lookOf(def);
    if (this.look.intensity <= 0) return;
    switch (def.effect) {
      case 'launch': {
        this.ring(a.lastPos, 3.4, 0xffa23a, 0.45);
        this.ring(a.lastPos, 2, 0xffffff, 0.3);
        this.blast(a.lastPos, 0xffa23a, 22, 5);
        a.thrustUntil = a.time + 1.1;
        this.cast(a.lastPos, 0xffa23a, 'FWOOSH!');
        this.shake = Math.max(this.shake, 0.02 * this.look.intensity);
        break;
      }
      case 'nova':
        this.nova(pos, Number(p.radius ?? 8));
        this.cast(pos, 0x7fd6ff, 'FREEZE!');
        break;
      case 'teleport':
        this.blink(a.lastPos, pos);
        this.cast(pos, 0xb06bff, 'POOF!');
        break;
      case 'heal':
        this.pillar(pos, 0x5dff8a, 'cross');
        this.cast(pos, 0x5dff8a, `+${Math.round(Number(p.amount ?? 50))} HP`);
        this.ring(pos, 1.8, 0x5dff8a, 0.6);
        break;
      case 'shield':
        this.bubble(pos, 0x58a8ff);
        this.cast(pos, 0x58a8ff, 'SHIELD!');
        this.ring(pos, 2.2, 0x58a8ff, 0.5);
        break;
      case 'energy':
        this.pillar(pos, 0x39d2ff, 'spark');
        this.cast(pos, 0x39d2ff, 'CHARGED!');
        this.ring(pos, 1.8, 0x39d2ff, 0.5);
        break;
      default:
        this.ring(pos, 2, 0xffd34a, 0.5);
    }
  }

  /** Frost Nova: ice ring to the real radius, shards flying out, frost disc that lingers. */
  private nova(center: THREE.Vector3, radius: number) {
    const group = new THREE.Group();
    group.position.set(center.x, center.y + 0.06, center.z);
    this.scene.add(group);
    const mats: THREE.Material[] = [];
    const mk = (c: number, o: number) => {
      const m = glowMat(this.lc(c), o);
      mats.push(m);
      return m;
    };
    const ring = new THREE.Mesh(RING_GEO, mk(0xbfeaff, 1));
    ring.rotation.x = -Math.PI / 2;
    const ring2 = new THREE.Mesh(RING_GEO, mk(0x5ac8ff, 0.8));
    ring2.rotation.x = -Math.PI / 2;
    const disc = new THREE.Mesh(DISC_GEO, mk(0x7fd6ff, 0.32));
    disc.rotation.x = -Math.PI / 2;
    const dome = new THREE.Mesh(SPHERE_GEO, mk(0xaee6ff, 0.35));
    group.add(ring, ring2, disc, dome);
    const shardMat = mk(0xe8f8ff, 0.9);
    const shards: { mesh: THREE.Mesh; dir: THREE.Vector3 }[] = [];
    const n = Math.round(26 * this.look.intensity);
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + Math.random() * 0.2;
      const shard = new THREE.Mesh(BOX_GEO, shardMat);
      shard.scale.set(0.05, 0.05, 0.28 + Math.random() * 0.25);
      shard.rotation.y = -ang;
      group.add(shard);
      shards.push({ mesh: shard, dir: new THREE.Vector3(Math.cos(ang), 0.15 + Math.random() * 0.3, Math.sin(ang)) });
    }
    const glow = 5 * this.look.intensity;
    const light = this.lights.lend(center.clone().setY(center.y + 0.8), this.lc(0x8fd8ff), glow, radius * 2, 1.6);
    this.push({
      object: group,
      life: 2.2,
      tick: (t) => {
        const fast = easeOut(Math.min(1, t * 3.2));
        ring.scale.setScalar(Math.max(0.01, radius * fast));
        ring2.scale.setScalar(Math.max(0.01, radius * easeOut(Math.min(1, t * 2.4))));
        (ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t * 1.8);
        (ring2.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.8 - t * 1.4);
        dome.scale.set(radius * 0.5 * fast, radius * 0.3 * fast, radius * 0.5 * fast);
        (dome.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.35 * (1 - t * 3));
        disc.scale.setScalar(Math.max(0.01, radius * fast));
        (disc.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.32 * (1 - Math.max(0, t - 0.4) / 0.6));
        for (const s of shards) {
          const d = radius * fast * 0.95;
          s.mesh.position.set(s.dir.x * d, s.dir.y * (1 - t) * 1.2 + 0.1, s.dir.z * d);
        }
        shardMat.opacity = Math.max(0, 0.9 * (1 - t * 1.6));
        light.intensity = glow * (1 - t * 2);
      },
      dispose: () => {
        mats.forEach((m) => m.dispose());
        light.off();
      },
    });
  }

  /** Blink: the old spot collapses, a streak crosses, the new spot flashes. */
  private blink(from: THREE.Vector3, to: THREE.Vector3) {
    const mk = (at: THREE.Vector3, inward: boolean) => {
      const g = new THREE.Group();
      g.position.set(at.x, at.y + 0.9, at.z);
      const mat = glowMat(this.lc(0xb06bff), 0.9);
      const ring = new THREE.Mesh(RING_GEO, mat);
      const core = new THREE.Mesh(SPHERE_GEO, glowMat(this.lc(0xf0dcff), 0.9));
      g.add(ring, core);
      this.scene.add(g);
      this.push({
        object: g,
        life: 0.5,
        tick: (t) => {
          const k = inward ? 1 - t : t;
          ring.scale.setScalar(Math.max(0.01, 1.4 * (inward ? k : easeOut(t))));
          ring.lookAt(this.cameraTarget(g.position));
          core.scale.set(0.35 * (inward ? k : 1 - t), 1.0 * (inward ? k : 1 - t), 0.35 * (inward ? k : 1 - t));
          (core.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - t * 0.6);
          mat.opacity = 0.9 * (1 - t);
        },
        dispose: () => {
          mat.dispose();
          (core.material as THREE.Material).dispose();
        },
      });
    };
    mk(from, true);
    mk(to, false);
    this.streak(from, to, this.lc(0xc690ff));
    this.blast(to, 0xb06bff, 14, 3);
  }

  private cameraTarget(v: THREE.Vector3): THREE.Vector3 {
    return new THREE.Vector3(v.x, v.y + 5, v.z + 0.001);
  }

  private streak(from: THREE.Vector3, to: THREE.Vector3, color: number) {
    const len = from.distanceTo(to);
    if (len < 0.3) return;
    const mid = from.clone().add(to).multiplyScalar(0.5);
    mid.y += 0.9;
    const mat = glowMat(color, 0.8);
    const mesh = new THREE.Mesh(BOX_GEO, mat);
    mesh.position.copy(mid);
    mesh.scale.set(0.14, 0.14, len);
    mesh.lookAt(to.x, to.y + 0.9, to.z);
    this.scene.add(mesh);
    this.push({
      object: mesh,
      life: 0.4,
      tick: (t) => {
        mat.opacity = 0.8 * (1 - t);
        mesh.scale.x = mesh.scale.y = Math.max(0.005, 0.14 * (1 - t));
      },
      dispose: () => mat.dispose(),
    });
  }

  /** Rising symbols (plus signs for health, sparks for energy) in a column around the body. */
  private pillar(pos: THREE.Vector3, colorBase: number, kind: 'cross' | 'spark') {
    const color = this.lc(colorBase);
    const total = Math.round(14 * this.look.intensity);
    for (let i = 0; i < total; i++) {
      const mesh = this.makeParticleMesh(color, kind === 'cross' ? 'cross' : 'puff');
      const ang = Math.random() * Math.PI * 2;
      const r = 0.3 + Math.random() * 0.4;
      mesh.position.set(pos.x + Math.cos(ang) * r, pos.y + 0.1 + Math.random() * 0.4, pos.z + Math.sin(ang) * r);
      const size = (kind === 'cross' ? 0.16 + Math.random() * 0.08 : 0.05 + Math.random() * 0.04) * this.look.size;
      this.scene.add(mesh);
      this.parts.push({
        mesh,
        vel: new THREE.Vector3(0, 1.2 + Math.random() * 1.4, 0),
        age: -Math.random() * 0.25,
        life: 1.1,
        size,
        gravity: 0,
      });
    }
    const glow = 4 * this.look.intensity;
    const light = this.lights.lend(pos.clone().setY(pos.y + 1), color, glow, 6);
    this.push({
      object: new THREE.Object3D(),
      life: 0.7,
      tick: (t) => {
        light.intensity = glow * (1 - t);
      },
      dispose: () => light.off(),
    });
  }

  /** Shield Cell: a hex-ish bubble that pops in and settles. */
  private bubble(pos: THREE.Vector3, colorBase: number) {
    const color = this.lc(colorBase);
    const sz = this.look.size;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.5,
      wireframe: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), mat);
    mesh.position.set(pos.x, pos.y + 0.95, pos.z);
    this.scene.add(mesh);
    this.push({
      object: mesh,
      life: 0.8,
      tick: (t) => {
        const k = (0.5 + easeOut(Math.min(1, t * 2.5)) * 0.75) * sz;
        mesh.scale.set(k * 0.7, k * 1.2, k * 0.7);
        mat.opacity = 0.7 * (1 - t);
        mesh.rotation.y += 0.05;
      },
      dispose: () => {
        mat.dispose();
        mesh.geometry.dispose();
      },
    });
  }

  private ring(pos: THREE.Vector3, radiusBase: number, colorBase: number, life: number) {
    const radius = radiusBase * this.look.size;
    const mat = glowMat(this.lc(colorBase), Math.min(1, this.look.intensity));
    const ring = new THREE.Mesh(RING_GEO, mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, pos.y + 0.07, pos.z);
    this.scene.add(ring);
    this.push({
      object: ring,
      life,
      tick: (t) => {
        ring.scale.setScalar(Math.max(0.01, radius * easeOut(t)));
        mat.opacity = 1 - t;
      },
      dispose: () => mat.dispose(),
    });
  }

  /** A burst of sparks from a point. */
  private blast(pos: THREE.Vector3, colorBase: number, countBase: number, speed: number) {
    const color = this.lc(colorBase);
    const count = Math.round(countBase * (this.look.intensity > 1 ? this.look.intensity : Math.min(1, this.look.intensity)));
    for (let i = 0; i < count; i++) {
      const mesh = this.makeParticleMesh(color, 'puff');
      mesh.position.set(pos.x, pos.y + 0.2, pos.z);
      const ang = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.8);
      this.scene.add(mesh);
      this.parts.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(ang) * sp, 1 + Math.random() * 2.5, Math.sin(ang) * sp),
        age: 0,
        life: 0.55 + Math.random() * 0.35,
        size: 0.06 + Math.random() * 0.06,
        gravity: 7,
      });
    }
  }

  // ── Timed buffs ───────────────────────────────────────────────────────

  private addBuff(a: Actor, def: PowerupDef, pos: THREE.Vector3, announce: boolean) {
    const slug = def.slug;
    const styles = buffStyles(def);
    if (!styles.length) return;
    this.look = lookOf(def);
    const primary = styles[0];
    if (announce) {
      this.ring(pos, 2.6, primary.color, 0.55);
      this.blast(pos, primary.color, Math.round(16 * this.look.intensity), 3.2);
      this.cast(pos, primary.color, `${def.name.toUpperCase()}!`);
    }
    for (const s of styles) {
      const key = `${slug}:${s.key}`;
      a.styles.set(key, s);
      if (s.shell !== undefined && s.shell > 0) {
        const m = this.shellMat(s.color, s.shell);
        const shell = new THREE.Mesh(SPHERE_GEO, m);
        this.scene.add(shell);
        a.shells.set(key, shell);
      }
      if (s.radius) {
        const m = glowMat(s.color, 0.18);
        const field = new THREE.Mesh(DISC_GEO, m);
        field.rotation.x = -Math.PI / 2;
        field.scale.setScalar(s.radius);
        this.scene.add(field);
        a.fields.set(key, field);
        const edge = new THREE.Mesh(RING_GEO, glowMat(s.color, 0.6));
        edge.rotation.x = -Math.PI / 2;
        field.add(edge);
      }
    }
  }

  private removeBuff(a: Actor, slug: string, pos: THREE.Vector3) {
    const prefix = `${slug}:`;
    let color = 0xffffff;
    for (const key of [...a.styles.keys()]) {
      if (!key.startsWith(prefix)) continue;
      color = a.styles.get(key)!.color;
      a.styles.delete(key);
      const shell = a.shells.get(key);
      if (shell) {
        shell.removeFromParent();
        a.shells.delete(key);
      }
      const field = a.fields.get(key);
      if (field) {
        field.traverse((o) => ((o as THREE.Mesh).material as THREE.Material | undefined)?.dispose());
        field.removeFromParent();
        a.fields.delete(key);
      }
    }
    this.look = { color: null, intensity: 1, size: 1 };
    // The effect running out: a quick fade-out ring and a few falling motes.
    this.ring(pos, 1.6, color, 0.45);
    this.blast(pos, color, 8, 1.6);
  }

  private clearBuffs(a: Actor) {
    for (const shell of a.shells.values()) shell.removeFromParent();
    for (const field of a.fields.values()) {
      field.traverse((o) => ((o as THREE.Mesh).material as THREE.Material | undefined)?.dispose());
      field.removeFromParent();
    }
    a.shells.clear();
    a.fields.clear();
    a.styles.clear();
  }

  private syncShield(a: Actor, pos: THREE.Vector3, on: boolean) {
    if (on && !a.shieldShell) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x58a8ff,
        transparent: true,
        opacity: 0.18,
        wireframe: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), mat);
      mesh.scale.set(0.78, 1.28, 0.78);
      mesh.position.set(pos.x, pos.y + 0.95, pos.z);
      this.scene.add(mesh);
      a.shieldShell = mesh;
    } else if (!on && a.shieldShell) {
      this.bubblePop(a.shieldShell.position);
      this.clearShield(a);
    }
  }

  private bubblePop(at: THREE.Vector3) {
    this.blast(new THREE.Vector3(at.x, at.y - 0.9, at.z), 0x58a8ff, 14, 3);
  }

  private clearShield(a: Actor) {
    if (!a.shieldShell) return;
    a.shieldShell.removeFromParent();
    (a.shieldShell.material as THREE.Material).dispose();
    a.shieldShell.geometry.dispose();
    a.shieldShell = undefined;
  }

  private emitBuffs(a: Actor, dt: number) {
    const speed = Math.hypot(a.vel.x, a.vel.z) / Math.max(dt, 0.001);
    for (const [key, s] of a.styles) {
      if (s.rate <= 0) {
        if (s.emit === 'spike') this.emitSpikes(a, key, dt);
        continue;
      }
      if (s.emit === 'streak' && speed < 3) continue;
      const carry = (a.carry.get(key) ?? 0) + s.rate * dt;
      const n = Math.floor(carry);
      a.carry.set(key, carry - n);
      for (let i = 0; i < n; i++) this.emitOne(a, s, speed);
    }
  }

  private emitOne(a: Actor, s: Style, speed: number) {
    const p = a.lastPos;
    const ang = Math.random() * Math.PI * 2;
    const r = 0.25 + Math.random() * 0.35;
    const mesh = this.makeParticleMesh(s.color, s.key === 'regen' ? 'cross' : s.key === 'feather' ? 'feather' : 'puff');
    let vel = new THREE.Vector3();
    let life = 0.8;
    let size = 0.05 + Math.random() * 0.04;
    let gravity = 0;
    let center: THREE.Vector3 | undefined;
    let angle: number | undefined;
    let radius: number | undefined;
    switch (s.emit) {
      case 'rise':
        mesh.position.set(p.x + Math.cos(ang) * r, p.y + 0.1 + Math.random() * 1.5, p.z + Math.sin(ang) * r);
        vel.set(0, 0.9 + Math.random() * 1.2, 0);
        size = s.key === 'dmg' ? 0.09 + Math.random() * 0.06 : size * 1.3;
        if (s.key === 'regen') size = 0.14;
        break;
      case 'fall':
        mesh.position.set(p.x + Math.cos(ang) * r * 1.4, p.y + 1.9 + Math.random() * 0.5, p.z + Math.sin(ang) * r * 1.4);
        vel.set(0, -0.5 - Math.random() * 0.4, 0);
        life = 1.5;
        size = 0.1;
        break;
      case 'orbit':
        center = new THREE.Vector3(p.x, 0, p.z);
        mesh.position.set(p.x, p.y + 0.2 + Math.random() * 1.5, p.z);
        angle = ang;
        radius = s.radius ? Math.min(s.radius, 7) * (0.7 + Math.random() * 0.3) : 0.55 + Math.random() * 0.2;
        vel.set(0, s.radius ? 0.05 : 0.3, 0);
        life = s.radius ? 1.6 : 1.2;
        size = s.radius ? 0.1 : 0.06;
        break;
      case 'streak': {
        const back = new THREE.Vector3(-a.vel.x, 0, -a.vel.z).normalize();
        mesh.position.set(p.x + (Math.random() - 0.5) * 0.7, p.y + 0.15 + Math.random() * 1.5, p.z + (Math.random() - 0.5) * 0.7);
        vel = back.multiplyScalar(Math.min(6, speed * 0.4));
        life = 0.35;
        size = 0.07;
        mesh.scale.z = 3;
        break;
      }
      case 'foot':
        mesh.position.set(p.x + Math.cos(ang) * r, p.y + 0.05, p.z + Math.sin(ang) * r);
        vel.set(Math.cos(ang) * 0.3, 0.7, Math.sin(ang) * 0.3);
        life = 0.6;
        size = 0.08;
        break;
      case 'suck':
        mesh.position.set(p.x + Math.cos(ang) * 1.3, p.y + 0.3 + Math.random() * 1.3, p.z + Math.sin(ang) * 1.3);
        vel.set(-Math.cos(ang) * 1.5, 0, -Math.sin(ang) * 1.5);
        life = 0.8;
        size = 0.08;
        break;
      default:
        return;
    }
    this.scene.add(mesh);
    size *= s.scale ?? 1;
    this.parts.push({ mesh, vel, age: 0, life, size, gravity, center, angle, radius });
  }

  /** Thorns: little spikes that jut out around the body now and then. */
  private emitSpikes(a: Actor, key: string, dt: number) {
    const carry = (a.carry.get(key) ?? 0) + dt * 2.2;
    const n = Math.floor(carry);
    a.carry.set(key, carry - n);
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * Math.PI * 2;
      const mesh = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.4, 5), this.mat(0xff9a3a));
      mesh.position.set(a.lastPos.x + Math.cos(ang) * 0.5, a.lastPos.y + 0.4 + Math.random() * 1.2, a.lastPos.z + Math.sin(ang) * 0.5);
      mesh.rotation.z = -Math.PI / 2;
      mesh.rotation.y = -ang;
      this.scene.add(mesh);
      this.push({
        object: mesh,
        life: 0.5,
        tick: (t) => {
          const k = t < 0.3 ? t / 0.3 : 1 - (t - 0.3) / 0.7;
          mesh.scale.set(Math.max(0.01, k), 1, 1);
        },
        dispose: () => mesh.geometry.dispose(),
      });
    }
  }

  /** Rocket Boots thrust: flame and smoke under the feet while rising. */
  private emitThrust(a: Actor, dt: number) {
    const n = Math.max(1, Math.round(60 * dt));
    for (let i = 0; i < n; i++) {
      const hot = Math.random() < 0.6;
      const mesh = this.makeParticleMesh(hot ? 0xffb347 : 0xff5a1a, 'puff');
      mesh.position.set(a.lastPos.x + (Math.random() - 0.5) * 0.35, a.lastPos.y + 0.1, a.lastPos.z + (Math.random() - 0.5) * 0.35);
      this.scene.add(mesh);
      this.parts.push({
        mesh,
        vel: new THREE.Vector3((Math.random() - 0.5) * 1.4, -3.5 - Math.random() * 2.5, (Math.random() - 0.5) * 1.4),
        age: 0,
        life: 0.4 + Math.random() * 0.25,
        size: 0.16 + Math.random() * 0.1,
        gravity: 0,
      });
    }
    if (Math.random() < 0.5) {
      const smoke = new THREE.Mesh(PUFF_GEO, this.smokeMat());
      smoke.position.set(a.lastPos.x, a.lastPos.y + 0.2, a.lastPos.z);
      this.scene.add(smoke);
      this.parts.push({
        mesh: smoke,
        vel: new THREE.Vector3((Math.random() - 0.5) * 0.8, -0.6, (Math.random() - 0.5) * 0.8),
        age: 0,
        life: 0.9,
        size: 0.3,
        gravity: -0.4,
      });
    }
  }

  // ── Helpers ───────────────────────────────────────────────────────────

  private smokeM?: THREE.MeshBasicMaterial;
  private smokeMat() {
    return (this.smokeM ??= new THREE.MeshBasicMaterial({ color: 0x6b645c, transparent: true, opacity: 0.45, depthWrite: false, fog: false }));
  }

  private mat(color: number): THREE.MeshBasicMaterial {
    let m = this.mats.get(color);
    if (!m) {
      m = glowMat(color, 0.95);
      this.mats.set(color, m);
    }
    return m;
  }

  private shellMat(color: number, opacity: number): THREE.MeshBasicMaterial {
    const k = color + opacity * 1e9;
    let m = this.shellMats.get(k);
    if (!m) {
      m = glowMat(color, opacity);
      this.shellMats.set(k, m);
    }
    return m;
  }

  private makeParticleMesh(color: number, shape: 'puff' | 'cross' | 'feather'): THREE.Mesh {
    const geo = shape === 'cross' ? crossGeo() : shape === 'feather' ? BOX_GEO : PUFF_GEO;
    const mesh = new THREE.Mesh(geo, this.mat(color));
    if (shape === 'feather') mesh.scale.set(0.02, 0.2, 0.08);
    return mesh;
  }

  private push(fx: Omit<Transient, 'age'>) {
    this.active.push({ ...fx, age: 0 });
  }
}

let crossG: THREE.BufferGeometry | null = null;
/** A plus sign flat in space (billboard-ish: it faces +Z and spins slowly via scale only). */
function crossGeo(): THREE.BufferGeometry {
  if (crossG) return crossG;
  const s = new THREE.Shape();
  const a = 0.5;
  const b = 0.17;
  s.moveTo(-b, -a);
  s.lineTo(b, -a);
  s.lineTo(b, -b);
  s.lineTo(a, -b);
  s.lineTo(a, b);
  s.lineTo(b, b);
  s.lineTo(b, a);
  s.lineTo(-b, a);
  s.lineTo(-b, b);
  s.lineTo(-a, b);
  s.lineTo(-a, -b);
  s.lineTo(-b, -b);
  s.closePath();
  crossG = new THREE.ShapeGeometry(s);
  return crossG;
}

export { col as parseFxColor };
