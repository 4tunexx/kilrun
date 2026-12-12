/**
 * Practice bots for Play Test. A bot is a simple humanoid you can shoot or
 * punch, with a weapon you pick, and it can be told to come after you. It
 * lives only in the preview scene: nothing here is networked or saved.
 */
import * as THREE from 'three';
import {
  BARE_HANDS_ITEM,
  HANDS_ID,
  WEAPON_PACK,
  findWeaponPackDef,
  weaponPackModelUrl,
} from '@shared/weapon-pack';
import { ThreeCharacter } from '../entities/three-character';
import type { NetPlayerState } from '../net/types';
import { resolveWeaponHoldPose, weaponIsGunOriented } from './map-document';

/** The part of a character the bots drive: the real player body, or nothing in tests. */
export interface BotView {
  root: THREE.Object3D;
  aimPitch: number;
  update(player: NetPlayerState, dt: number, cameraYaw?: number, moveWish?: { fwd: number; strafe: number }, aimHeld?: boolean): void;
  fireShot(): void;
  triggerAttack(style: 'attack' | 'punch' | 'heavy'): void;
  equipWeaponMesh(modelUrl: string, combat?: Record<string, unknown>): Promise<void>;
  unequipWeapon(): Promise<void>;
  setBodyColor(index: number): void;
  setBodyYaw?(yaw: number): void;
  destroy(): void;
}

function defaultView(): BotView | null {
  // The character loads models in the browser; tests and the server have none.
  if (typeof window === 'undefined') return null;
  return new ThreeCharacter('Bot', false, {}) as unknown as BotView;
}

export interface BotWeapon {
  id: string;
  label: string;
  kind: 'hitscan' | 'melee';
  damage: number;
  range: number;
  cooldownMs: number;
  pellets: number;
  cone: number;
  mag: number;
  reloadMs: number;
  category: string;
}

export function botWeapon(id: string): BotWeapon {
  const pack = id === HANDS_ID ? undefined : findWeaponPackDef(id);
  if (!pack) {
    return {
      id: HANDS_ID,
      label: 'Bare hands',
      kind: 'melee',
      damage: BARE_HANDS_ITEM.damage,
      range: BARE_HANDS_ITEM.range,
      cooldownMs: BARE_HANDS_ITEM.cooldownMs,
      pellets: 1,
      cone: BARE_HANDS_ITEM.coneRadians,
      mag: 0,
      reloadMs: 0,
      category: 'hands',
    };
  }
  return {
    id: pack.id,
    label: pack.label,
    kind: pack.kind,
    damage: pack.damage,
    range: pack.range,
    cooldownMs: pack.cooldownMs,
    pellets: Math.max(1, pack.pellets),
    cone: pack.coneRadians,
    mag: pack.kind === 'hitscan' ? Math.max(1, pack.magSize) : 0,
    reloadMs: pack.reloadMs,
    category: pack.category,
  };
}

/** Everything a bot can be handed, grouped for a menu. */
export function botWeaponChoices(): { group: string; items: { id: string; label: string }[] }[] {
  const groups = new Map<string, { id: string; label: string }[]>();
  groups.set('hands', [{ id: HANDS_ID, label: 'Bare hands' }]);
  for (const w of WEAPON_PACK) {
    const list = groups.get(w.category) ?? [];
    list.push({ id: w.id, label: w.label });
    groups.set(w.category, list);
  }
  return [...groups].map(([group, items]) => ({ group, items }));
}

export interface TestBotInfo {
  id: number;
  weaponId: string;
  hp: number;
  maxHp: number;
  aggressive: boolean;
  dead: boolean;
}

interface Bot extends TestBotInfo {
  weapon: BotWeapon;
  group: THREE.Group;
  view: BotView | null;
  state: NetPlayerState;
  attackSeq: number;
  sprinting: boolean;
  hpFill: THREE.Mesh;
  hpBar: THREE.Group;
  yaw: number;
  cooldownAt: number;
  mag: number;
  reloadEnd: number;
  strafeDir: number;
  strafeUntil: number;
  swingAt: number;
  flashUntil: number;
  deadAt: number;
}

export interface BotWorld {
  /** Meshes that block movement and sight. */
  collidables: THREE.Object3D[];
  /** The player's feet (three space, y up). */
  target: THREE.Vector3;
  targetAlive: boolean;
  camera: THREE.Camera;
  now: number;
  /** The bot hurt the player. */
  damagePlayer: (amount: number, from: THREE.Vector3, weapon: BotWeapon) => void;
  /** A bot fired or swung (for sound). */
  onAttack?: (weapon: BotWeapon, at: THREE.Vector3) => void;
}

const BOT_SPEED = 3.4;
const SPHERES: [number, number][] = [
  [0.45, 0.36], // legs
  [1.1, 0.42], // torso
  [1.62, 0.22], // head
];
const sphere = new THREE.Sphere();
const hitPoint = new THREE.Vector3();
const down = new THREE.Vector3(0, -1, 0);
const ray = new THREE.Raycaster();

export class TestBots {
  readonly group = new THREE.Group();
  /** Called when the list or a bot's state changes (for the menu). */
  onChange: (() => void) | null = null;
  private bots: Bot[] = [];
  private nextId = 1;
  private tracers: { line: THREE.Line; until: number }[] = [];
  private makeView: () => BotView | null;

  constructor(makeView: () => BotView | null = defaultView) {
    this.group.name = 'test_bots';
    this.makeView = makeView;
  }

  /** Put a weapon (or bare hands) into a bot's hands. */
  private equip(view: BotView | null, weapon: BotWeapon) {
    if (!view) return;
    if (weapon.id === HANDS_ID) {
      void view.unequipWeapon();
      return;
    }
    const def = findWeaponPackDef(weapon.id);
    if (!def) return;
    const url = weaponPackModelUrl(def);
    void view.equipWeaponMesh(url, {
      kind: def.kind,
      damage: def.damage,
      range: def.range,
      cooldownMs: def.cooldownMs,
      coneRadians: def.coneRadians,
      ...(resolveWeaponHoldPose(undefined, weaponIsGunOriented(def.kind, url)) ?? {}),
    });
  }

  /** Where the bot is, in the form the character body reads (sim x = three z, y = three x). */
  private syncState(b: Bot, now: number) {
    const pos = b.group.position;
    const st = b.state;
    st.x = pos.z;
    st.y = pos.x;
    st.z = pos.y;
    st.health = b.hp;
    st.isAlive = !b.dead;
    st.cameraYaw = b.yaw;
    st.isSprinting = b.sprinting;
    st.attackSeq = b.attackSeq;
    st.weaponReloadMs = b.weapon.reloadMs;
    st.reloadEndsAt = b.reloadEnd > now ? Date.now() + (b.reloadEnd - now) : 0;
  }

  snapshot(): TestBotInfo[] {
    return this.bots.map((b) => ({
      id: b.id,
      weaponId: b.weapon.id,
      hp: Math.max(0, Math.round(b.hp)),
      maxHp: b.maxHp,
      aggressive: b.aggressive,
      dead: b.dead,
    }));
  }

  private emit() {
    this.onChange?.();
  }

  spawn(at: THREE.Vector3, yaw: number, weaponId: string, aggressive: boolean): number {
    const weapon = botWeapon(weaponId);
    const group = new THREE.Group();
    const view = this.makeView();
    if (view) {
      view.setBodyYaw?.(yaw);
      // The body places itself from the bot's state each frame.
      this.group.add(view.root);
      this.equip(view, weapon);
    }
    const state = {
      sessionId: 'bot',
      userId: 'bot',
      username: 'Bot',
      avatarUrl: '',
      x: at.z,
      y: at.x,
      z: at.y,
      vz: 0,
      aimAngle: 0,
      cameraYaw: yaw,
      health: 100,
      energy: 100,
      role: 'runner',
      isAlive: true,
      hasFinished: false,
      isCrouching: false,
      isGrounded: true,
      isSprinting: false,
      isSliding: false,
      isFlipping: false,
      isReady: true,
    } as unknown as NetPlayerState;

    const hpBar = new THREE.Group();
    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(0.8, 0.09),
      new THREE.MeshBasicMaterial({ color: 0x111111, depthTest: false, transparent: true, opacity: 0.8 })
    );
    const hpFill = new THREE.Mesh(
      new THREE.PlaneGeometry(0.78, 0.07),
      new THREE.MeshBasicMaterial({ color: 0x3ddc6a, depthTest: false })
    );
    hpFill.position.z = 0.001;
    bg.renderOrder = 998;
    hpFill.renderOrder = 999;
    hpBar.add(bg, hpFill);
    hpBar.position.y = 2.05;
    group.add(hpBar);

    group.position.copy(at);
    group.rotation.y = yaw;
    this.group.add(group);

    const bot: Bot = {
      id: this.nextId++,
      weaponId: weapon.id,
      weapon,
      hp: 100,
      maxHp: 100,
      aggressive,
      dead: false,
      group,
      view,
      state,
      attackSeq: 0,
      sprinting: false,
      hpFill,
      hpBar,
      yaw,
      cooldownAt: 0,
      mag: weapon.mag,
      reloadEnd: 0,
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      strafeUntil: 0,
      swingAt: -1e9,
      flashUntil: 0,
      deadAt: 0,
    };
    this.bots.push(bot);
    this.emit();
    return bot.id;
  }

  private find(id: number) {
    return this.bots.find((b) => b.id === id);
  }

  remove(id: number) {
    const i = this.bots.findIndex((b) => b.id === id);
    if (i < 0) return;
    this.dispose(this.bots[i]!);
    this.bots.splice(i, 1);
    this.emit();
  }

  clear() {
    this.bots.forEach((b) => this.dispose(b));
    this.bots = [];
    this.emit();
  }

  private dispose(b: Bot) {
    if (b.view) {
      this.group.remove(b.view.root);
      b.view.destroy();
    }
    this.group.remove(b.group);
    b.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose?.();
    });
  }

  setWeapon(id: number, weaponId: string) {
    const b = this.find(id);
    if (!b) return;
    // Rebuilding is simplest: same spot, same state, new weapon.
    const at = b.group.position.clone();
    const { hp, aggressive, dead } = b;
    this.remove(id);
    const nid = this.spawn(at, b.yaw, weaponId, aggressive);
    const nb = this.find(nid);
    if (nb) {
      nb.hp = hp;
      if (dead) this.kill(nb, 0);
      this.paint(nb);
    }
  }

  setAggressive(id: number, on: boolean) {
    const b = this.find(id);
    if (!b) return;
    b.aggressive = on;
    this.emit();
  }

  revive(id: number) {
    const b = this.find(id);
    if (!b) return;
    b.hp = b.maxHp;
    b.dead = false;
    b.state.health = b.maxHp;
    this.paint(b);
    this.emit();
  }

  private paint(b: Bot) {
    const f = Math.max(0.001, b.hp / b.maxHp);
    b.hpFill.scale.x = f;
    b.hpFill.position.x = -0.39 * (1 - f);
    (b.hpFill.material as THREE.MeshBasicMaterial).color.set(f > 0.5 ? 0x3ddc6a : f > 0.25 ? 0xf0b429 : 0xe5484d);
    b.hpBar.visible = !b.dead;
  }

  private kill(b: Bot, now: number) {
    b.dead = true;
    b.hp = 0;
    b.deadAt = now;
    this.paint(b);
  }

  /** Hurt a bot. Returns true when it died. */
  damage(id: number, amount: number, now: number): boolean {
    const b = this.find(id);
    if (!b || b.dead) return false;
    b.hp = Math.max(0, b.hp - amount);
    b.flashUntil = now + 120;
    if (b.hp <= 0) this.kill(b, now);
    else this.paint(b);
    this.emit();
    return b.dead;
  }

  /** First live bot a ray meets within `maxDist`. */
  hitscan(
    r: THREE.Ray,
    maxDist: number
  ): { id: number; dist: number; head: boolean; point: THREE.Vector3 } | null {
    let best: { id: number; dist: number; head: boolean; point: THREE.Vector3 } | null = null;
    for (const b of this.bots) {
      if (b.dead) continue;
      SPHERES.forEach(([y, rad], i) => {
        sphere.center.copy(b.group.position).y += y;
        sphere.radius = rad;
        if (r.intersectSphere(sphere, hitPoint)) {
          const d = hitPoint.distanceTo(r.origin);
          if (d <= maxDist && (!best || d < best.dist)) {
            best = { id: b.id, dist: d, head: i === 2, point: hitPoint.clone() };
          }
        }
      });
    }
    return best;
  }

  /** Where a bot stands (feet), for floating hit numbers. */
  positionOf(id: number): THREE.Vector3 | null {
    const b = this.find(id);
    return b ? b.group.position.clone() : null;
  }

  /** Live bots within `reach` of `from` and in front of `forward`. */
  meleeTargets(from: THREE.Vector3, forward: THREE.Vector3, reach: number): number[] {
    const out: number[] = [];
    const to = new THREE.Vector3();
    for (const b of this.bots) {
      if (b.dead) continue;
      to.copy(b.group.position).y += 1.1;
      to.sub(from);
      const d = to.length();
      if (d > reach + 0.5) continue;
      if (d < 0.8 || to.normalize().dot(forward) > 0.3) out.push(b.id);
    }
    return out;
  }

  private groundAt(x: number, y: number, z: number, world: BotWorld): number | null {
    if (!world.collidables.length) return null;
    ray.set(new THREE.Vector3(x, y + 1.2, z), down);
    ray.far = 30;
    const hits = ray.intersectObjects(world.collidables, true);
    return hits.length ? hits[0]!.point.y : null;
  }

  private blocked(from: THREE.Vector3, dir: THREE.Vector3, len: number, world: BotWorld) {
    if (!world.collidables.length) return false;
    ray.set(from, dir);
    ray.far = len;
    return ray.intersectObjects(world.collidables, true).length > 0;
  }

  private tracer(from: THREE.Vector3, to: THREE.Vector3, now: number) {
    const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.9 }));
    this.group.add(line);
    this.tracers.push({ line, until: now + 70 });
  }

  update(dt: number, world: BotWorld) {
    const { now, target } = world;
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i]!;
      if (now >= t.until) {
        this.group.remove(t.line);
        t.line.geometry.dispose();
        (t.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      }
    }
    for (const b of this.bots) {
      b.hpBar.quaternion.copy(world.camera.quaternion);
      b.hpBar.quaternion.premultiply(b.group.quaternion.clone().invert());
      b.hpBar.position.y = 2.05;
      if (b.dead) {
        this.drive(b, dt, now, false);
        continue;
      }

      const pos = b.group.position;
      // Stay on the floor under the feet.
      const gy = this.groundAt(pos.x, pos.y, pos.z, world);
      if (gy !== null) {
        const dy = gy - pos.y;
        pos.y += dy > 0 ? Math.min(dy, 6 * dt + 0.2) : Math.max(dy, -20 * dt);
      } else if (pos.y > target.y) {
        pos.y = Math.max(target.y, pos.y - 20 * dt);
      }

      const dx = target.x - pos.x;
      const dz = target.z - pos.z;
      const dist = Math.hypot(dx, dz);

      if (b.aggressive && world.targetAlive) {
        const want = Math.atan2(dx, dz);
        let diff = want - b.yaw;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        b.yaw += THREE.MathUtils.clamp(diff, -dt * 7, dt * 7);

        const w = b.weapon;
        const keep = w.kind === 'melee' ? Math.max(0.9, w.range * 0.6) : Math.min(w.range * 0.55, 11);
        let fwd = 0;
        let side = 0;
        if (dist > keep + 1) fwd = 1;
        else if (w.kind === 'hitscan' && dist < keep - 2) fwd = -0.7;
        else if (w.kind === 'hitscan') {
          if (now > b.strafeUntil) {
            b.strafeDir = Math.random() < 0.5 ? -1 : 1;
            b.strafeUntil = now + 900 + Math.random() * 1200;
          }
          side = b.strafeDir * 0.6;
        }
        if (fwd || side) {
          const sy = Math.sin(b.yaw);
          const cy = Math.cos(b.yaw);
          const mx = sy * fwd + cy * side;
          const mz = cy * fwd - sy * side;
          const dir = new THREE.Vector3(mx, 0, mz);
          const len = dir.length();
          if (len > 0.01) {
            dir.divideScalar(len);
            const probe = pos.clone();
            probe.y += 0.7;
            if (!this.blocked(probe, dir, 0.7, world)) {
              const sp = BOT_SPEED * (w.kind === 'melee' ? 1.25 : 1);
              pos.x += dir.x * sp * dt * Math.min(1, len);
              pos.z += dir.z * sp * dt * Math.min(1, len);
            }
          }
        }
        this.attack(b, dist, world);
      }
      b.group.rotation.y = 0;
      this.drive(b, dt, now, b.aggressive && world.targetAlive && dist < b.weapon.range + 6);
    }
  }

  /** Let the character body animate: walking, aiming, hit reactions and dying. */
  private drive(b: Bot, dt: number, now: number, aiming: boolean) {
    if (!b.view) return;
    b.sprinting = b.aggressive && !aiming && !b.dead;
    this.syncState(b, now);
    b.view.update(b.state, dt, b.yaw, undefined, aiming);
  }

  private attack(b: Bot, dist: number, world: BotWorld) {
    const { now } = world;
    const w = b.weapon;
    if (b.reloadEnd > 0) {
      if (now < b.reloadEnd) return;
      b.reloadEnd = 0;
      b.mag = w.mag;
    }
    if (now < b.cooldownAt) return;
    const eye = b.group.position.clone();
    eye.y += 1.4;
    const chest = world.target.clone();
    chest.y += 1.2;
    const want = Math.atan2(world.target.x - b.group.position.x, world.target.z - b.group.position.z);
    const facing = Math.abs(Math.atan2(Math.sin(want - b.yaw), Math.cos(want - b.yaw)));
    if (facing > 0.35) return;

    if (w.kind === 'melee') {
      if (dist > w.range + 0.4) return;
      b.cooldownAt = now + w.cooldownMs * 1.15;
      b.swingAt = now;
      b.attackSeq += 1;
      b.view?.triggerAttack(w.id === HANDS_ID ? 'punch' : 'attack');
      world.onAttack?.(w, b.group.position);
      world.damagePlayer(w.damage, b.group.position, w);
      return;
    }
    if (dist > w.range) return;
    // Needs a clear line to the chest.
    const dir = chest.clone().sub(eye);
    const len = dir.length();
    dir.divideScalar(len || 1);
    if (this.blocked(eye, dir, Math.max(0, len - 0.4), world)) return;

    b.cooldownAt = now + w.cooldownMs * 1.25;
    b.swingAt = now;
    b.attackSeq += 1;
    b.view?.fireShot();
    if (w.mag > 0) {
      b.mag -= 1;
      if (b.mag <= 0) b.reloadEnd = now + Math.max(600, w.reloadMs);
    }
    world.onAttack?.(w, b.group.position);
    // Aim gets worse with distance and with a wide spread.
    const chance = THREE.MathUtils.clamp(0.8 - dist * 0.035 - w.cone * 1.2, 0.12, 0.85);
    let hits = 0;
    for (let p = 0; p < w.pellets; p++) if (Math.random() < chance) hits++;
    const end = hits
      ? chest
      : chest.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2.4, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 2.4));
    const muzzle = eye.clone().addScaledVector(dir, 0.6);
    this.tracer(muzzle, end, now);
    if (hits) {
      const fall = w.pellets > 1 ? 1 - Math.min(0.7, (dist / w.range) * 0.7) : 1;
      world.damagePlayer(w.damage * hits * fall, b.group.position, w);
    }
  }
}
