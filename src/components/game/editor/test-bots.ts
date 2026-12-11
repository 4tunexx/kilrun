/**
 * Practice bots for Play Test. A bot is a simple humanoid you can shoot or
 * punch, with a weapon you pick, and it can be told to come after you. It
 * lives only in the preview scene: nothing here is networked or saved.
 */
import * as THREE from 'three';
import { BARE_HANDS_ITEM, HANDS_ID, WEAPON_PACK, findWeaponPackDef } from '@shared/weapon-pack';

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
  armR: THREE.Group;
  gun: THREE.Mesh | null;
  body: THREE.Mesh[];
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

  constructor() {
    this.group.name = 'test_bots';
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
    const mat = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 });
    const body: THREE.Mesh[] = [];
    const part = (geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(geo, mat(color));
      m.position.set(x, y, z);
      m.castShadow = true;
      group.add(m);
      body.push(m);
      return m;
    };
    part(new THREE.BoxGeometry(0.2, 0.8, 0.22), 0x30343c, -0.13, 0.4, 0);
    part(new THREE.BoxGeometry(0.2, 0.8, 0.22), 0x30343c, 0.13, 0.4, 0);
    part(new THREE.BoxGeometry(0.5, 0.65, 0.28), 0xb3392f, 0, 1.12, 0);
    part(new THREE.SphereGeometry(0.17, 16, 12), 0xd9b08c, 0, 1.62, 0);
    part(new THREE.BoxGeometry(0.12, 0.6, 0.12), 0xb3392f, -0.34, 1.1, 0);
    // The right arm pivots at the shoulder so it can swing or point.
    const armR = new THREE.Group();
    armR.position.set(0.34, 1.4, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, 0.12), mat(0xb3392f));
    arm.position.y = -0.3;
    armR.add(arm);
    body.push(arm);
    let gun: THREE.Mesh | null = null;
    if (weapon.id !== HANDS_ID) {
      const len = weapon.category === 'sniper' ? 1.0 : weapon.kind === 'melee' ? 0.5 : weapon.category === 'pistol' ? 0.28 : 0.7;
      gun = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, len), mat(0x15171a));
      gun.position.set(0, -0.6, len / 2 - 0.05);
      armR.add(gun);
      body.push(gun);
    }
    group.add(armR);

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
      armR,
      gun,
      body,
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
    b.group.rotation.x = 0;
    b.group.position.y += 0.01;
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
    b.group.rotation.x = -Math.PI / 2;
    b.group.position.y += 0.22;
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
      const hurt = now < b.flashUntil;
      b.body.forEach((m) => {
        const mm = m.material as THREE.MeshStandardMaterial;
        mm.emissive.setHex(hurt ? 0xff3030 : 0x000000);
      });
      if (b.dead) continue;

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
      b.group.rotation.y = b.yaw;
      // Walk bob and the swing / point pose of the right arm.
      const swing = Math.max(0, 1 - (now - b.swingAt) / 280);
      const holding = b.weapon.kind === 'hitscan' && b.weapon.id !== HANDS_ID;
      const rest = holding ? -1.35 : 0;
      b.armR.rotation.x = rest + (b.weapon.kind === 'melee' ? -swing * 2.1 : -swing * 0.2);
    }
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
