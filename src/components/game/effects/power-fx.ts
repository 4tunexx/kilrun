/**
 * Visual effects for the skill-tree powers, driven only by the synced ability
 * state (the same `*EndsAt` stamps the HUD reads), so they look identical for
 * the local player, remote players and Play Test.
 *
 * Each actor is watched every frame: a stamp that moves forward is an
 * activation. The first frame an actor is seen only records the stamps, so
 * joining a match never replays old effects.
 */
import * as THREE from 'three';
import { simToThree } from '@/lib/platformer-sim';
import { playSound } from './soundboard';
import { FxLights, type LentLight } from './fx-lights';
import { getPowerFxStyle, type PowerFxStyle } from '@shared/power-definitions';

/** The slice of ability state the effects read (live schema or Play Test host). */
export interface PowerFxAbility {
  visibilityEndsAt?: number;
  flyEndsAt?: number;
  hookEndsAt?: number;
  berserkEndsAt?: number;
  bulletEndsAt?: number;
  thunderEndsAt?: number;
  backflipEndsAt?: number;
  slamEndsAt?: number;
  slamImpactAt?: number;
  slamImpactX?: number;
  slamImpactY?: number;
  slamImpactRadius?: number;
}

export interface PowerFxOptions {
  /** Looks to use instead of the saved power definitions (the editor previews drafts). */
  styleOverride?: Record<string, PowerFxStyle>;
  /** Radius (m) of a Thunder Bolt, for the strike ring. Defaults to 5. */
  thunderRadius?: number;
  /** Comic burst and word when a power goes off. */
  onCast?: (at: THREE.Vector3, color: string, word: string) => void;
}

interface Transient {
  object: THREE.Object3D;
  age: number;
  life: number;
  /** Called with 0..1 progress; return false to end early. */
  tick: (t: number, dt: number) => void;
  dispose: () => void;
}

interface ActorFx {
  seen: Required<PowerFxAbility>;
  lastPos: THREE.Vector3;
  aura?: THREE.Group;
  auraKind?: 'berserk' | 'fly' | 'bullet';
  auraColor?: number;
  light?: LentLight;
  emberTimer: number;
}

const ADD = THREE.AdditiveBlending;

export function glowMat(color: number | string, opacity = 1): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: ADD,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
}

export const RING_GEO = new THREE.RingGeometry(0.82, 1, 64);
export const DISC_GEO = new THREE.CircleGeometry(1, 40);
export const SPHERE_GEO = new THREE.SphereGeometry(1, 24, 16);
export const PUFF_GEO = new THREE.SphereGeometry(1, 10, 8);
export const BOX_GEO = new THREE.BoxGeometry(1, 1, 1);

export const easeOut = (t: number) => 1 - (1 - t) * (1 - t) * (1 - t);

export class PowerFx {
  private readonly scene: THREE.Scene;
  private readonly actors = new Map<string, ActorFx>();
  private readonly active: Transient[] = [];
  private shake = 0;
  private time = 0;
  private opts: PowerFxOptions;
  private readonly lights: FxLights;

  constructor(scene: THREE.Scene, opts: PowerFxOptions = {}) {
    this.scene = scene;
    this.opts = opts;
    this.lights = new FxLights(scene);
  }

  private cast(at: THREE.Vector3, base: number, word: string) {
    this.opts.onCast?.(at.clone().setY(at.y + 1.1), `#${new THREE.Color(this.c(base)).getHexString()}`, word);
  }

  /** The look of the power now being played (set by using()). */
  private fxs = { color: 0, hasColor: false, intensity: 1, size: 1 };

  private styleOf(key: string) {
    const o = this.opts.styleOverride?.[key];
    if (o) {
      const hex = o.color && /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : '';
      return { color: hex, intensity: o.intensity ?? 1, size: o.size ?? 1 };
    }
    return getPowerFxStyle(key);
  }

  /** Select a power's look; false when its effect is switched off. */
  private using(key: string): boolean {
    const st = this.styleOf(key);
    this.fxs.hasColor = !!st.color;
    this.fxs.color = st.color ? parseInt(st.color.slice(1), 16) : 0;
    this.fxs.intensity = st.intensity;
    this.fxs.size = st.size;
    return st.intensity > 0;
  }

  /** The authored colour, else `base`. */
  private c(base: number, shade = 1): number {
    if (!this.fxs.hasColor) return base;
    const col = new THREE.Color(this.fxs.color);
    col.multiplyScalar(shade);
    return col.getHex();
  }

  setOptions(opts: PowerFxOptions) {
    this.opts = { ...this.opts, ...opts };
  }

  /** Camera shake (0..~0.05) the caller should fold into its own shake, then clear. */
  consumeShake(): number {
    const s = this.shake;
    this.shake = 0;
    return s;
  }

  /**
   * Watch one actor. `pos` is the actor's feet in three.js space.
   * `listener` (three space) scales the shake by distance; omit for "always".
   */
  trackActor(
    id: string,
    ability: PowerFxAbility | undefined,
    pos: THREE.Vector3,
    listener?: THREE.Vector3 | null
  ) {
    if (!ability) return;
    const now = Date.now();
    let actor = this.actors.get(id);
    const cur: Required<PowerFxAbility> = {
      visibilityEndsAt: ability.visibilityEndsAt ?? 0,
      flyEndsAt: ability.flyEndsAt ?? 0,
      hookEndsAt: ability.hookEndsAt ?? 0,
      berserkEndsAt: ability.berserkEndsAt ?? 0,
      bulletEndsAt: ability.bulletEndsAt ?? 0,
      thunderEndsAt: ability.thunderEndsAt ?? 0,
      backflipEndsAt: ability.backflipEndsAt ?? 0,
      slamEndsAt: ability.slamEndsAt ?? 0,
      slamImpactAt: ability.slamImpactAt ?? 0,
      slamImpactX: ability.slamImpactX ?? 0,
      slamImpactY: ability.slamImpactY ?? 0,
      slamImpactRadius: ability.slamImpactRadius ?? 0,
    };
    if (!actor) {
      actor = { seen: cur, lastPos: pos.clone(), emberTimer: 0 };
      this.actors.set(id, actor);
      return;
    }
    const prev = actor.seen;
    const fresh = (a: number, b: number) => a > 0 && a !== b && a > now - 1500;

    if (fresh(cur.slamImpactAt, prev.slamImpactAt) && this.using('slam')) {
      const [cx, , cz] = simToThree(cur.slamImpactX, cur.slamImpactY, 0);
      const center = new THREE.Vector3(cx, pos.y, cz);
      this.shockwave(center, cur.slamImpactRadius || 5);
      this.cast(center, 0xffb347, 'KABOOM!');
      if (!listener || center.distanceTo(listener) < 45) playSound('power_slam_impact');
      this.addShake(center, listener, 0.045 * this.fxs.intensity, cur.slamImpactRadius * 3);
    }
    if (cur.slamEndsAt > 0 && prev.slamEndsAt === 0 && this.using('slam')) this.leapBurst(pos);
    if ((fresh(cur.thunderEndsAt, prev.thunderEndsAt) || (cur.thunderEndsAt > 0 && prev.thunderEndsAt === 0)) && this.using('thunder')) {
      this.lightning(pos, this.opts.thunderRadius ?? 5);
      this.cast(pos, 0x7ec4ff, 'ZAP!');
      if (!listener || pos.distanceTo(listener) < 45) playSound('power_thunder_strike');
      this.addShake(pos, listener, 0.03 * this.fxs.intensity, 18);
    }
    if (cur.hookEndsAt > 0 && prev.hookEndsAt === 0 && this.using('hook')) {
      this.rope(actor.lastPos, pos);
      this.cast(pos, 0xffd27a, 'THWIP!');
    }
    if (cur.backflipEndsAt > 0 && prev.backflipEndsAt === 0 && this.using('backflip')) {
      this.streak(actor.lastPos, pos, 0x9ad7ff, 0.18);
      this.dustRing(actor.lastPos, 1.4, 0xd8d0c0);
      this.cast(actor.lastPos, 0x9ad7ff, 'WHOOSH!');
    }
    if (cur.visibilityEndsAt > 0 && prev.visibilityEndsAt === 0 && this.using('visibility')) this.cloakShimmer(pos, 0x9fb7ff);
    if (cur.visibilityEndsAt === 0 && prev.visibilityEndsAt > 0 && this.using('visibility')) this.cloakShimmer(pos, 0xffffff);
    if (cur.berserkEndsAt > 0 && prev.berserkEndsAt === 0 && this.using('berserk')) {
      this.burstRing(pos, 3.2, 0xff2a1a, 0.5);
      this.cast(pos, 0xff3a2a, 'RAAAGH!');
      this.addShake(pos, listener, 0.025 * this.fxs.intensity, 12);
    }
    if (cur.flyEndsAt > 0 && prev.flyEndsAt === 0 && this.using('fly')) {
      this.burstRing(pos, 2.4, 0xbfe9ff, 0.45);
      this.dustRing(pos, 2, 0xffffff);
      this.cast(pos, 0xbfe9ff, 'WHOOSH!');
    }
    if (cur.bulletEndsAt > 0 && prev.bulletEndsAt === 0 && this.using('bullet')) {
      this.burstRing(pos, 2.0, 0xffd34a, 0.4);
      this.cast(pos, 0xffd34a, 'LOCK & LOAD!');
    }

    actor.seen = cur;
    actor.lastPos.copy(pos);
    this.syncAura(actor, pos, now);
  }

  /** Drop the effects of actors that left (call with the ids still in the match). */
  pruneActors(keep: Iterable<string>) {
    const alive = new Set(keep);
    for (const [id, actor] of this.actors) {
      if (alive.has(id)) continue;
      this.clearAura(actor);
      this.actors.delete(id);
    }
  }

  update(dt: number) {
    this.time += dt;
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
    for (const actor of this.actors.values()) {
      if (actor.aura) {
        const pulse = 1 + Math.sin(this.time * 9) * 0.06;
        if (actor.auraKind === 'berserk') actor.aura.scale.setScalar(pulse * 1.05 * ((actor.aura.userData.size as number) || 1));
        else actor.aura.scale.setScalar(pulse * ((actor.aura.userData.size as number) || 1));
        actor.aura.rotation.y += dt * (actor.auraKind === 'fly' ? 2.4 : 1.2);
      }
      if (actor.light) actor.light.intensity = (1.6 + Math.sin(this.time * 14) * 0.5) * this.styleOf(actor.auraKind ?? 'berserk').intensity;
      // Embers / wind streaks around active auras.
      if (actor.aura && actor.auraKind) {
        actor.emberTimer -= dt;
        if (actor.emberTimer <= 0) {
          actor.emberTimer = actor.auraKind === 'berserk' ? 0.05 : 0.09;
          this.ember(actor);
        }
      }
    }
  }

  dispose() {
    for (const fx of this.active) {
      fx.object.removeFromParent();
      fx.dispose();
    }
    this.active.length = 0;
    for (const actor of this.actors.values()) this.clearAura(actor);
    this.actors.clear();
    this.lights.dispose();
  }

  // ── Effects ─────────────────────────────────────────────────────────────

  /** The slam's landing: rings racing out to the real damage radius, dome, dust, debris, cracks. */
  shockwave(center: THREE.Vector3, radiusReal: number) {
    const radius = radiusReal * this.fxs.size;
    const group = new THREE.Group();
    group.position.copy(center);
    group.position.y += 0.05;
    this.scene.add(group);

    const mats: THREE.Material[] = [];
    const mk = (color: number, opacity = 1) => {
      const m = glowMat(color, opacity);
      mats.push(m);
      return m;
    };

    const rings: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(RING_GEO, mk(i === 0 ? 0xffffff : i === 1 ? this.c(0xffb347) : this.c(0xff5a2a, 0.8)));
      ring.rotation.x = -Math.PI / 2;
      ring.scale.setScalar(0.01);
      group.add(ring);
      rings.push(ring);
    }
    const flash = new THREE.Mesh(DISC_GEO, mk(this.c(0xfff1c0, 1.2), 0.9));
    flash.rotation.x = -Math.PI / 2;
    group.add(flash);
    const dome = new THREE.Mesh(SPHERE_GEO, mk(this.c(0xffc27a), 0.5));
    group.add(dome);

    // Radial cracks: thin strips flat on the ground.
    const cracks: THREE.Mesh[] = [];
    const crackMat = mk(this.c(0xff8a3a), 0.9);
    const crackCount = 9;
    for (let i = 0; i < crackCount; i++) {
      const len = radius * (0.45 + Math.random() * 0.5);
      const crack = new THREE.Mesh(BOX_GEO, crackMat);
      crack.scale.set(len, 0.01, 0.07 + Math.random() * 0.05);
      const a = (i / crackCount) * Math.PI * 2 + Math.random() * 0.4;
      crack.position.set(Math.cos(a) * len * 0.5, 0, Math.sin(a) * len * 0.5);
      crack.rotation.y = -a;
      group.add(crack);
      cracks.push(crack);
    }

    // Dust and rubble thrown out and up.
    const puffs: { mesh: THREE.Mesh; vx: number; vy: number; vz: number; size: number }[] = [];
    const puffMat = new THREE.MeshBasicMaterial({ color: 0xcfc4ad, transparent: true, opacity: 0.6, depthWrite: false, fog: false });
    mats.push(puffMat);
    const puffCount = Math.round((18 + radius * 3) * this.fxs.intensity);
    for (let i = 0; i < puffCount; i++) {
      const mesh = new THREE.Mesh(PUFF_GEO, puffMat);
      const a = Math.random() * Math.PI * 2;
      const speed = radius * (0.9 + Math.random() * 1.1);
      const size = 0.14 + Math.random() * 0.22;
      mesh.position.set(Math.cos(a) * 0.3, 0.1, Math.sin(a) * 0.3);
      mesh.scale.setScalar(size);
      group.add(mesh);
      puffs.push({ mesh, vx: Math.cos(a) * speed, vy: 1.5 + Math.random() * 4, vz: Math.sin(a) * speed, size });
    }

    const glow = 6 * this.fxs.intensity;
    const light = this.lights.lend(group.position.clone().setY(group.position.y + 0.6), this.c(0xffa24a), glow, radius * 2.2, 1.6);

    this.push({
      object: group,
      life: 0.95,
      tick: (t, dt) => {
        const out = easeOut(Math.min(1, t * 1.6));
        rings.forEach((ring, i) => {
          const tt = Math.max(0, Math.min(1, (t - i * 0.06) * 1.7));
          ring.scale.setScalar(Math.max(0.01, radius * easeOut(tt)));
          (ring.material as THREE.MeshBasicMaterial).opacity = (1 - tt) * (i === 0 ? 1 : 0.8);
        });
        flash.scale.setScalar(Math.max(0.01, radius * 0.35 * (0.4 + out)));
        (flash.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 * (1 - t * 2.4));
        dome.scale.setScalar(Math.max(0.01, radius * 0.45 * out));
        dome.scale.y = Math.max(0.01, radius * 0.28 * out);
        (dome.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.5 * (1 - t * 2));
        crackMat.opacity = Math.max(0, 0.9 * (1 - Math.max(0, t - 0.4) / 0.6));
        for (const c of cracks) c.scale.y = 0.01;
        for (const p of puffs) {
          p.vy -= 9 * dt;
          p.mesh.position.x += p.vx * dt * (1 - t * 0.7);
          p.mesh.position.z += p.vz * dt * (1 - t * 0.7);
          p.mesh.position.y = Math.max(0.05, p.mesh.position.y + p.vy * dt);
          p.mesh.scale.setScalar(p.size * (1 + t * 2.2));
        }
        puffMat.opacity = Math.max(0, 0.6 * (1 - t));
        light.intensity = glow * (1 - t * 2.5);
      },
      dispose: () => {
        mats.forEach((m) => m.dispose());
        light.off();
      },
    });
  }

  /** Thunder Bolt: a forked bolt from the sky to the centre, a flash and a ring at the real radius. */
  lightning(center: THREE.Vector3, radiusReal: number) {
    const radius = radiusReal * this.fxs.size;
    const k = this.fxs.intensity;
    const group = new THREE.Group();
    group.position.copy(center);
    this.scene.add(group);
    const mats: THREE.Material[] = [];
    const geos: THREE.BufferGeometry[] = [];
    const boltMat = new THREE.LineBasicMaterial({ color: this.c(0xcfe6ff, 1.2), transparent: true, opacity: 1, blending: ADD, depthWrite: false, fog: false });
    const haloMat = new THREE.LineBasicMaterial({ color: this.c(0x6aa8ff), transparent: true, opacity: 0.8, blending: ADD, depthWrite: false, fog: false });
    mats.push(boltMat, haloMat);

    const makeBolt = (x: number, z: number, height: number, jitter: number) => {
      const pts: THREE.Vector3[] = [];
      const steps = 11;
      for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        const y = height * (1 - f);
        const amp = jitter * (i === steps ? 0 : 1);
        pts.push(new THREE.Vector3(x + (Math.random() - 0.5) * amp, y, z + (Math.random() - 0.5) * amp));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      geos.push(geo);
      group.add(new THREE.Line(geo, boltMat));
      // a few thick-looking neighbours
      for (let k = 0; k < 2; k++) {
        const g2 = new THREE.BufferGeometry().setFromPoints(
          pts.map((p) => new THREE.Vector3(p.x + (Math.random() - 0.5) * 0.18, p.y, p.z + (Math.random() - 0.5) * 0.18))
        );
        geos.push(g2);
        group.add(new THREE.Line(g2, haloMat));
      }
    };
    makeBolt(0, 0, 14, 1.6);
    const strikes = Math.round((2 + radius * 0.6) * k);
    for (let i = 0; i < strikes; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = radius * (0.3 + Math.random() * 0.65);
      makeBolt(Math.cos(a) * d, Math.sin(a) * d, 9 + Math.random() * 4, 1.1);
    }

    const ring = new THREE.Mesh(RING_GEO, glowMat(this.c(0x8fc4ff)));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    const ringMat = ring.material as THREE.MeshBasicMaterial;
    mats.push(ringMat);
    group.add(ring);
    const scorch = new THREE.Mesh(DISC_GEO, glowMat(this.c(0x4a78ff), 0.45));
    scorch.rotation.x = -Math.PI / 2;
    scorch.position.y = 0.04;
    const scorchMat = scorch.material as THREE.MeshBasicMaterial;
    mats.push(scorchMat);
    group.add(scorch);
    const light = this.lights.lend(center.clone().setY(center.y + 3), this.c(0xb5d4ff), 14 * k, radius * 4, 1.5);

    this.push({
      object: group,
      life: 0.7,
      tick: (t) => {
        const flicker = t < 0.35 ? (Math.sin(t * 90) > -0.2 ? 1 : 0.25) : Math.max(0, 1 - (t - 0.35) / 0.65);
        boltMat.opacity = flicker;
        haloMat.opacity = flicker * 0.8;
        const r = Math.max(0.01, radius * easeOut(Math.min(1, t * 2.2)));
        ring.scale.setScalar(r);
        ringMat.opacity = Math.max(0, 1 - t * 1.4);
        scorch.scale.setScalar(Math.max(0.01, radius * 0.9));
        scorchMat.opacity = Math.max(0, 0.45 * (1 - t));
        light.intensity = Math.max(0, 14 * k * flicker);
      },
      dispose: () => {
        mats.forEach((m) => m.dispose());
        geos.forEach((g) => g.dispose());
        light.off();
      },
    });
  }

  /** Take-off of the slam: a pulse under the feet and a ring of dust. */
  private leapBurst(pos: THREE.Vector3) {
    this.burstRing(pos, 2.6, 0xffc27a, 0.4);
    this.dustRing(pos, 1.8, 0xd8d0c0);
  }

  private burstRing(pos: THREE.Vector3, radiusBase: number, colorBase: number, life: number) {
    const radius = radiusBase * this.fxs.size;
    const ring = new THREE.Mesh(RING_GEO, glowMat(this.c(colorBase), Math.min(1, this.fxs.intensity)));
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(pos);
    ring.position.y += 0.08;
    this.scene.add(ring);
    const mat = ring.material as THREE.MeshBasicMaterial;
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

  private dustRing(pos: THREE.Vector3, radius: number, color: number) {
    const group = new THREE.Group();
    group.position.copy(pos);
    this.scene.add(group);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false, fog: false });
    const puffs: { mesh: THREE.Mesh; dir: THREE.Vector3; size: number }[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.random() * 0.3;
      const mesh = new THREE.Mesh(PUFF_GEO, mat);
      const size = 0.12 + Math.random() * 0.12;
      mesh.scale.setScalar(size);
      mesh.position.y = 0.1;
      group.add(mesh);
      puffs.push({ mesh, dir: new THREE.Vector3(Math.cos(a), 0.3, Math.sin(a)), size });
    }
    this.push({
      object: group,
      life: 0.6,
      tick: (t) => {
        for (const p of puffs) {
          p.mesh.position.set(p.dir.x * radius * easeOut(t), 0.1 + p.dir.y * t, p.dir.z * radius * easeOut(t));
          p.mesh.scale.setScalar(p.size * (1 + t * 2));
        }
        mat.opacity = 0.55 * (1 - t);
      },
      dispose: () => mat.dispose(),
    });
  }

  /** A bright streak from where the actor was to where it is now (hook pull / dash). */
  private streak(from: THREE.Vector3, to: THREE.Vector3, colorBase: number, widthBase: number) {
    const color = this.c(colorBase);
    const width = widthBase * this.fxs.size;
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    if (len < 0.3) return;
    const mid = new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5);
    mid.y += 0.9;
    const mesh = new THREE.Mesh(BOX_GEO, glowMat(color, 0.85));
    mesh.position.copy(mid);
    mesh.scale.set(width, width, len);
    mesh.lookAt(to.x, to.y + 0.9, to.z);
    this.scene.add(mesh);
    const mat = mesh.material as THREE.MeshBasicMaterial;
    this.push({
      object: mesh,
      life: 0.32,
      tick: (t) => {
        mat.opacity = 0.85 * (1 - t);
        mesh.scale.x = mesh.scale.y = Math.max(0.005, width * (1 - t * 0.8));
      },
      dispose: () => mat.dispose(),
    });
  }

  /** Grapple Hook: the rope that pulled them, whipping back, with the claw at the far end. */
  private rope(from: THREE.Vector3, to: THREE.Vector3) {
    const len = from.distanceTo(to);
    if (len < 0.3) return;
    const far = to.clone().add(new THREE.Vector3(0, 1.1, 0));
    const near = from.clone().add(new THREE.Vector3(0, 1.1, 0));
    const across = new THREE.Vector3(-(far.z - near.z), 0, far.x - near.x).normalize();
    const curve = new THREE.CatmullRomCurve3(
      Array.from({ length: 9 }, (_, i) => near.clone().lerp(far, i / 8).addScaledVector(across, i === 0 || i === 8 ? 0 : (i % 2 ? 1 : -1) * 0.12))
    );
    const group = new THREE.Group();
    const cord = new THREE.MeshBasicMaterial({ color: 0x3a2a1c, fog: false });
    const steel = new THREE.MeshBasicMaterial({ color: this.c(0xffd27a), fog: false });
    const tube = new THREE.TubeGeometry(curve, 24, 0.03 * this.fxs.size, 5);
    const claw = new THREE.ConeGeometry(0.14 * this.fxs.size, 0.36 * this.fxs.size, 4);
    const head = new THREE.Mesh(claw, steel);
    head.position.copy(far);
    head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), far.clone().sub(near).normalize());
    group.add(new THREE.Mesh(tube, cord), head);
    this.scene.add(group);
    const total = tube.index?.count ?? 0;
    this.push({
      object: group,
      life: 0.4,
      tick: (t) => {
        // Reeled in from the back.
        const gone = Math.floor((total * Math.max(0, t - 0.25)) / 0.75 / 3) * 3;
        tube.setDrawRange(Math.min(total, gone), total);
        head.scale.setScalar(Math.max(0.01, 1 - Math.max(0, t - 0.6) / 0.4));
      },
      dispose: () => [cord, steel, tube, claw].forEach((r) => r.dispose()),
    });
  }

  private cloakShimmer(pos: THREE.Vector3, colorBase: number) {
    const color = this.c(colorBase);
    const mesh = new THREE.Mesh(SPHERE_GEO, glowMat(color, 0.4));
    mesh.position.copy(pos);
    mesh.position.y += 0.9;
    this.scene.add(mesh);
    const mat = mesh.material as THREE.MeshBasicMaterial;
    this.push({
      object: mesh,
      life: 0.5,
      tick: (t) => {
        mesh.scale.set(0.5 + t * 0.9, 0.95 + t * 0.25, 0.5 + t * 0.9);
        mat.opacity = 0.4 * (1 - t);
      },
      dispose: () => mat.dispose(),
    });
  }

  private ember(actor: ActorFx) {
    if (Math.random() > this.styleOf(actor.auraKind ?? 'berserk').intensity) return;
    const color = actor.auraColor ?? (actor.auraKind === 'berserk' ? 0xff5a2a : actor.auraKind === 'fly' ? 0xcfeeff : 0xffd34a);
    const mesh = new THREE.Mesh(PUFF_GEO, glowMat(color, 0.9));
    const a = Math.random() * Math.PI * 2;
    const r = 0.35 + Math.random() * 0.3;
    mesh.position.copy(actor.lastPos);
    mesh.position.x += Math.cos(a) * r;
    mesh.position.z += Math.sin(a) * r;
    mesh.position.y += 0.1 + Math.random() * 1.4;
    mesh.scale.setScalar(0.035 + Math.random() * 0.04);
    this.scene.add(mesh);
    const mat = mesh.material as THREE.MeshBasicMaterial;
    const rise = actor.auraKind === 'fly' ? -1.2 : 1.6 + Math.random();
    this.push({
      object: mesh,
      life: 0.55,
      tick: (t, dt) => {
        mesh.position.y += rise * dt;
        mat.opacity = 0.9 * (1 - t);
      },
      dispose: () => mat.dispose(),
    });
  }

  // ── Persistent auras (berserk rage, flight, unlimited ammo) ──────────────

  private syncAura(actor: ActorFx, pos: THREE.Vector3, now: number) {
    const s = actor.seen;
    const kind: ActorFx['auraKind'] | undefined =
      s.berserkEndsAt > now ? 'berserk' : s.flyEndsAt > now ? 'fly' : s.bulletEndsAt > now ? 'bullet' : undefined;
    if (kind !== actor.auraKind) {
      this.clearAura(actor);
      if (kind && this.using(kind)) this.makeAura(actor, kind);
    }
    if (actor.aura) actor.aura.position.set(pos.x, pos.y + 0.95, pos.z);
    if (actor.light) actor.light.move(pos.x, pos.y + 1.1, pos.z);
  }

  private makeAura(actor: ActorFx, kind: 'berserk' | 'fly' | 'bullet') {
    const color = this.c(kind === 'berserk' ? 0xff2a1a : kind === 'fly' ? 0xbfe9ff : 0xffd34a);
    actor.auraColor = color;
    const group = new THREE.Group();
    group.userData.size = this.fxs.size;
    const shell = new THREE.Mesh(SPHERE_GEO, glowMat(color, kind === 'berserk' ? 0.26 : 0.16));
    shell.scale.set(0.7, 1.15, 0.7);
    group.add(shell);
    const ring = new THREE.Mesh(RING_GEO, glowMat(color, 0.7));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.9;
    ring.scale.setScalar(kind === 'berserk' ? 1.1 : 0.8);
    group.add(ring);
    this.scene.add(group);
    actor.aura = group;
    actor.auraKind = kind;
    actor.light = this.lights.lend(actor.lastPos, color, 1.6 * this.fxs.intensity, kind === 'berserk' ? 7 : 4.5);
  }

  private clearAura(actor: ActorFx) {
    if (actor.aura) {
      actor.aura.removeFromParent();
      actor.aura.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | undefined;
        m?.dispose();
      });
      actor.aura = undefined;
    }
    if (actor.light) {
      actor.light.off();
      actor.light = undefined;
    }
    actor.auraKind = undefined;
  }

  private addShake(at: THREE.Vector3, listener: THREE.Vector3 | null | undefined, amp: number, range: number) {
    if (!listener) {
      this.shake = Math.max(this.shake, amp);
      return;
    }
    const d = at.distanceTo(listener);
    if (d > range) return;
    this.shake = Math.max(this.shake, amp * (1 - d / range));
  }

  private push(fx: Omit<Transient, 'age'>) {
    this.active.push({ ...fx, age: 0 });
  }
}
