/**
 * Horde enemies on screen: animated bodies (the pack character, or the spawner's
 * own model) sized by what the server rolled, with health bars, swings, flinches
 * and deaths. Keyed by monster id, so it never depends on list positions.
 */
import * as THREE from 'three';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { parseBossLook } from '@shared/horde-config';
import { dressBoss } from './boss-skin';
import { applyBossPose, BOSS_POSES } from './boss-poses';
import { dropAt, SLIDE_AT } from './boss-intro';
import { POSED_BOSS_ORDER } from './boss-poster';
import { MONSTER_BASE_HEIGHT, MONSTER_STATS, type MonsterKind } from '@shared/horde-waves';
import type { NetObstacleState } from '../net/types';
import { resolvePlayerBindings } from '../editor/map-document';
import { loadAnimatedPrefab, resolveModelSrc } from '../editor/model-scan';
import { normalizeCharacter } from '../renderer/asset-loader';
import { loadPackPlayerPrefab } from '../renderer/pack-player';
import { PlayerAnimController } from './player-anim-controller';

interface KindStyle {
  color: number;
  glow: number;
  glowStrength: number;
  /** Shoulder width relative to height. */
  girth: number;
}

export const MONSTER_STYLES: Record<MonsterKind, KindStyle> = {
  basic: { color: 0x7a9a45, glow: 0x1f3d0c, glowStrength: 0.35, girth: 1 },
  fast: { color: 0xf97316, glow: 0x9a3412, glowStrength: 0.55, girth: 0.88 },
  brute: { color: 0xa81b36, glow: 0x4c0519, glowStrength: 0.45, girth: 1.22 },
  boss: { color: 0x6d28d9, glow: 0x7e22ce, glowStrength: 0.7, girth: 1.18 },
  runt: { color: 0xd4c24a, glow: 0x6b5a0a, glowStrength: 0.5, girth: 0.85 },
  giant: { color: 0x3f5468, glow: 0x0f2233, glowStrength: 0.4, girth: 1.32 },
};
/** Bone spikes set these apart from a distance: a crown for the boss, horns for the heavies. */
const SPIKES: Partial<Record<MonsterKind, number>> = { boss: 6, giant: 2, brute: 2 };
/** Radius of the slam warning ring, matching the server's shockwave. */
const SLAM_RING = 5.5;
const ELITE_GLOW = 0xb45309;

const SPAWN_MS = 450;
const DEATH_MS = 1700;
const SINK_MS = 500;
/** Beyond this distance an enemy animates at a third of the frame rate. */
const FAR = 30;

interface Body {
  scene: THREE.Object3D;
  clips: THREE.AnimationClip[];
}

export function monsterKindOf(o: { monsterKind?: string; id?: string }): MonsterKind | null {
  if (o.monsterKind && o.monsterKind in MONSTER_STATS) return o.monsterKind as MonsterKind;
  // A game server from before enemies carried a kind.
  return o.id?.startsWith('mon_') ? 'basic' : null;
}

/** Shortest way round from one heading to another. */
export function turnToward(from: number, to: number, amount: number): number {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + delta * Math.min(1, Math.max(0, amount));
}

function textSprite(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true }));
  sprite.renderOrder = 999;
  return { sprite, canvas, ctx, map };
}

function disposeSprite(sprite: THREE.Sprite) {
  sprite.material.map?.dispose();
  sprite.material.dispose();
  sprite.removeFromParent();
}

class Monster {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private anim: PlayerAnimController | null = null;
  private hasClips = false;
  private placeholder: THREE.Mesh | null = null;
  private ring: THREE.Mesh | null = null;
  private bar: ReturnType<typeof textSprite> | null = null;
  private label: THREE.Sprite | null = null;
  private readonly target = new THREE.Vector3();
  private heading = 0;
  private speed = 0;
  private lastPower = '';
  private posed = 0;
  private introAt = 0;
  private seenAttack: number;
  private seenHp: number;
  private barHp = -1;
  private bornAt = performance.now();
  private diedAt = 0;
  private skipped = 0;
  private frames = 0;
  private disposed = false;
  private size: number;

  constructor(
    private state: NetObstacleState,
    private readonly kind: MonsterKind,
    loadBody: (state: NetObstacleState, kind: MonsterKind) => Promise<Body>
  ) {
    this.size = (state.height || MONSTER_BASE_HEIGHT) / MONSTER_BASE_HEIGHT;
    this.seenAttack = state.attackSeq ?? 0;
    this.seenHp = state.hp ?? 0;
    this.heading = state.facing ?? 0;
    this.place(state);
    this.root.position.copy(this.target);
    this.root.rotation.y = this.heading;
    this.root.add(this.body);

    const style = MONSTER_STYLES[kind];
    this.placeholder = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.3, 1.05, 4, 8),
      new THREE.MeshStandardMaterial({ color: style.color })
    );
    this.placeholder.position.y = 0.88;
    this.body.add(this.placeholder);
    this.addSpikes();
    this.applySize(0);

    const name = state.displayName || (kind === 'boss' ? 'BOSS' : '');
    if (name) {
      const { sprite } = textSprite(256, 56, (ctx) => {
        ctx.font = 'bold 34px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 6;
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.strokeText(name.slice(0, 20), 128, 28);
        ctx.fillStyle = kind === 'boss' ? '#e9d5ff' : '#fecaca';
        ctx.fillText(name.slice(0, 20), 128, 28);
      });
      sprite.scale.set(kind === 'boss' ? 2.2 : 1.4, kind === 'boss' ? 0.48 : 0.31, 1);
      sprite.position.y = MONSTER_BASE_HEIGHT * this.size + 0.48;
      this.label = sprite;
      this.root.add(sprite);
    }

    void loadBody(state, kind)
      .then(({ scene, clips }) => {
        if (this.disposed) return;
        this.removePlaceholder();
        this.body.add(scene);
        this.hasClips = clips.length > 0;
        this.anim = new PlayerAnimController(
          scene,
          clips,
          resolvePlayerBindings(undefined, clips.map((c) => c.name || '(unnamed)')),
          { blendSec: 0.15, life: true }
        );
      })
      .catch((err) => console.warn('[horde] enemy model failed to load', err));
  }

  private addSpikes() {
    const look = this.kind === 'boss' ? parseBossLook(this.state.bossLook) : null;
    // Spikes would poke through a skin's hat or helmet.
    const count = look?.skins?.length ? 0 : look?.spikes ?? SPIKES[this.kind] ?? 0;
    if (!count) return;
    const geometry = new THREE.ConeGeometry(0.06, 0.28, 6);
    const material = new THREE.MeshStandardMaterial({ color: 0xe7dcc2, roughness: 0.7 });
    for (let i = 0; i < count; i++) {
      const a = count === 2 ? (i ? Math.PI / 2 : -Math.PI / 2) : (i / count) * Math.PI * 2;
      const spike = new THREE.Mesh(geometry, material);
      spike.position.set(Math.sin(a) * 0.22, MONSTER_BASE_HEIGHT - 0.02, Math.cos(a) * 0.22);
      spike.rotation.set(Math.cos(a) * 0.5, 0, -Math.sin(a) * 0.5);
      this.body.add(spike);
    }
  }

  private updateRing() {
    const on = !this.diedAt && this.state.power === 'slam';
    if (on && !this.ring) {
      const radius = parseBossLook(this.state.bossLook)?.slamRadius ?? SLAM_RING;
      this.ring = new THREE.Mesh(
        new THREE.RingGeometry(radius - 0.35, radius, 48),
        new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false })
      );
      this.ring.rotation.x = -Math.PI / 2;
      this.ring.position.y = 0.06;
      this.root.add(this.ring);
    }
    if (this.ring) this.ring.visible = on;
  }

  private removePlaceholder() {
    if (!this.placeholder) return;
    this.placeholder.removeFromParent();
    this.placeholder.geometry.dispose();
    (this.placeholder.material as THREE.Material).dispose();
    this.placeholder = null;
  }

  private place(state: NetObstacleState) {
    // Same swizzle as toThree(): sim (x, y, z) -> three (y, z, x).
    this.target.set(state.y, state.z ?? 0, state.x);
  }

  private applySize(grow: number) {
    const girth = MONSTER_STYLES[this.kind].girth;
    const s = this.size * (0.25 + 0.75 * grow);
    const squash = this.anim?.squash ?? 0;
    const wide = s * girth * (1 - squash * 0.6);
    this.body.scale.set(wide, s * (1 + squash), wide);
  }

  /** Returns the health lost since the last call. */
  get isRoaring(): boolean {
    return this.state.power === 'roar';
  }

  get isSlowed(): boolean {
    return !!this.state.slowed;
  }

  sync(state: NetObstacleState): number {
    this.state = state;
    this.place(state);
    // The roar before a leap: the power-up pose, arms flung wide.
    if (state.power === 'roar' && this.lastPower !== 'roar') this.anim?.triggerPowerCast();
    this.lastPower = state.power ?? '';
    const attack = state.attackSeq ?? 0;
    if (attack !== this.seenAttack) {
      this.seenAttack = attack;
      this.anim?.triggerAttack('punch', state.intervalMs);
    }
    const hp = state.hp ?? 0;
    const lost = this.seenHp - hp;
    this.seenHp = hp;
    if (lost > 0) {
      // A boss barely feels a bullet; a small one is thrown about by it.
      this.anim?.triggerHit(Math.min(1.3, 0.35 + (lost / Math.max(1, state.maxHp ?? 100)) * 2.5));
      this.anim?.setVitality(hp / Math.max(1, state.maxHp ?? hp));
      return this.updateBar(hp, state.maxHp ?? 0), lost;
    }
    this.updateBar(hp, state.maxHp ?? 0);
    return 0;
  }

  /** Middle of the body, for effects. */
  chest(out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(this.root.position).setY(this.root.position.y + MONSTER_BASE_HEIGHT * this.size * 0.66);
  }

  freeze(ms: number) {
    this.anim?.freeze(ms);
  }

  /** Shown once an enemy is hurt, and always on elites and bosses. */
  private updateBar(hp: number, maxHp: number) {
    if (maxHp <= 0 || hp === this.barHp) return;
    const always = this.kind === 'boss' || this.state.elite;
    if (!always && hp >= maxHp) return;
    this.barHp = hp;
    if (!this.bar) {
      this.bar = textSprite(128, 16, () => {});
      const wide = this.kind === 'boss' ? 2.2 : Math.max(0.7, 0.8 * this.size);
      this.bar.sprite.scale.set(wide, this.kind === 'boss' ? 0.18 : 0.1, 1);
      this.bar.sprite.position.y = MONSTER_BASE_HEIGHT * this.size + 0.2;
      this.root.add(this.bar.sprite);
    }
    const { ctx, map } = this.bar;
    if (!ctx) return;
    const part = Math.max(0, Math.min(1, hp / maxHp));
    ctx.clearRect(0, 0, 128, 16);
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(0, 0, 128, 16);
    ctx.fillStyle = this.state.elite ? '#fbbf24' : this.kind === 'boss' ? '#c084fc' : '#ef4444';
    ctx.fillRect(2, 2, 124 * part, 12);
    map.needsUpdate = true;
  }

  die() {
    if (this.diedAt) return;
    this.diedAt = performance.now();
    if (this.bar) disposeSprite(this.bar.sprite);
    this.bar = null;
    if (this.label) disposeSprite(this.label);
    this.label = null;
  }

  /** True once a corpse is gone and can be dropped. */
  get introducing(): boolean {
    return this.state.power === 'intro';
  }

  update(dt: number, viewer: THREE.Vector3 | null): boolean {
    const now = performance.now();
    this.frames++;
    this.skipped += dt;
    const far = viewer ? viewer.distanceToSquared(this.root.position) > FAR * FAR : false;
    if (far && this.frames % 3 !== 0) return false;
    const step = this.skipped;
    this.skipped = 0;

    const before = this.root.position.clone();
    if (!this.diedAt) {
      if (this.root.position.distanceTo(this.target) > 6) this.root.position.copy(this.target);
      else this.root.position.lerp(this.target, 1 - Math.pow(0.001, step * 4));
      this.heading = turnToward(this.heading, this.state.facing ?? this.heading, step * 12);
      this.root.rotation.y = this.heading;
      this.applySize(Math.min(1, (now - this.bornAt) / SPAWN_MS));
      // Head back and shaking while it roars; pitched forward as it comes down.
      const roaring = this.state.power === 'roar';
      if (this.state.power !== 'intro')
      this.body.rotation.x += ((roaring ? -0.28 : this.state.power === 'leap' ? 0.35 : 0) - this.body.rotation.x) * Math.min(1, step * 9);
      this.body.position.x = roaring ? (Math.random() - 0.5) * 0.09 : 0;
      this.body.position.z = roaring ? (Math.random() - 0.5) * 0.09 : 0;
    }
    this.updateRing();
    const moved = Math.hypot(this.root.position.x - before.x, this.root.position.z - before.z);
    this.speed += (moved / Math.max(step, 1e-4) - this.speed) * Math.min(1, step * 10);

    const posing = this.kind === 'boss' && !this.diedAt && this.state.power === 'intro';
    if (posing && !this.introAt) this.introAt = now;
    const introAge = this.introAt ? (now - this.introAt) / 1000 : 0;
    if (this.introAt) {
      // It crashes down from above, and is drawn over its poster.
      this.body.position.y = posing ? dropAt(introAge) * MONSTER_BASE_HEIGHT * this.size : 0;
      this.body.traverse((o) => (o.renderOrder = posing ? POSED_BOSS_ORDER : 0));
      if (!posing) this.introAt = 0;
    }
    // Big bodies take long strides: pace the legs to the body's own scale.
    const pace = this.speed / Math.max(0.6, this.size);
    // The freeze frame behind its name.
    this.anim?.update(posing && introAge > SLIDE_AT ? step * 0.04 : step, {
      alive: !this.diedAt,
      moving: pace > 0.35,
      speed: pace,
      fwd: 1,
      right: 0,
      sprint: false,
      grounded: this.state.power !== 'leap',
      crouch: false,
      sliding: false,
      flipping: false,
      aiming: false,
    });

    // Introduction: strike this boss's pose on top of the idle.
    this.posed = posing ? Math.min(1, this.posed + step * 2.5) : 0;
    if (this.posed > 0 && !this.placeholder) {
      const pose = BOSS_POSES[parseBossLook(this.state.bossLook)?.pose ?? 0];
      if (pose) {
        this.body.rotation.x = pose.lean * this.posed;
        applyBossPose(this.body, pose, this.posed);
      }
    }
    // Its own name and health bar would sit in the middle of the shot.
    if (this.label) this.label.visible = !posing;
    if (this.bar) this.bar.sprite.visible = !posing;

    if (!this.hasClips && !this.diedAt && !this.placeholder && !posing) {
      // A model with no animations still bobs along.
      this.body.position.y = this.speed > 0.35 ? Math.abs(Math.sin(now / 110)) * 0.12 : 0;
    }
    if (!this.diedAt) return false;
    const gone = now - this.diedAt;
    if (!this.hasClips) this.body.rotation.x = -Math.min(1, gone / 400) * (Math.PI / 2);
    if (gone > DEATH_MS - SINK_MS) this.body.position.y -= step * 1.6 * this.size;
    return gone > DEATH_MS;
  }

  dispose() {
    this.disposed = true;
    this.anim?.dispose();
    this.anim = null;
    this.removePlaceholder();
    if (this.ring) {
      this.ring.geometry.dispose();
      (this.ring.material as THREE.Material).dispose();
    }
    if (this.bar) disposeSprite(this.bar.sprite);
    if (this.label) disposeSprite(this.label);
    this.root.removeFromParent();
  }
}

export class HordeMonsterLayer {
  private readonly root = new THREE.Group();
  private readonly alive = new Map<string, Monster>();
  private corpses: Monster[] = [];
  private packBody: Promise<Body> | null = null;
  private readonly customBodies = new Map<string, Promise<Body>>();
  /** One material per source material and look, shared by every enemy. */
  private readonly materials = new Map<string, THREE.Material>();

  /** An enemy lost health, whoever did it. */
  onHurt: ((at: THREE.Vector3, lost: number, who: { freeze(ms: number): void }) => void) | null = null;
  /** A boss opens its mouth and roars. */
  onRoar: ((at: THREE.Vector3) => void) | null = null;

  constructor(scene: THREE.Scene) {
    this.root.name = 'horde-monsters';
    scene.add(this.root);
  }

  get count(): number {
    return this.alive.size;
  }

  /** Match the on-screen enemies to the synced list (non-enemies are ignored). */
  sync(obstacles: Iterable<NetObstacleState>) {
    const seen = new Set<string>();
    for (const o of obstacles) {
      const kind = monsterKindOf(o);
      if (!kind) continue;
      seen.add(o.id);
      let monster = this.alive.get(o.id);
      if (!monster) {
        monster = new Monster(o, kind, this.loadBody);
        this.alive.set(o.id, monster);
        this.root.add(monster.root);
      }
      const quiet = !monster.isRoaring;
      const lost = monster.sync(o);
      if (quiet && monster.isRoaring) this.onRoar?.(monster.chest());
      if (lost > 0) this.onHurt?.(monster.chest(), lost, monster);
    }
    for (const [id, monster] of this.alive) {
      if (seen.has(id)) continue;
      this.alive.delete(id);
      monster.die();
      this.corpses.push(monster);
    }
  }

  /** Where the enemies in a slowing power stand. */
  slowedAt(): THREE.Vector3[] {
    return [...this.alive.values()].filter((m) => m.isSlowed).map((m) => m.root.position);
  }

  update(dt: number, viewer: THREE.Vector3 | null = null) {
    for (const monster of this.alive.values()) monster.update(dt, viewer);
    // The others step out of the shot while a boss is introduced.
    const introducing = [...this.alive.values()].some((m) => m.introducing);
    for (const monster of this.alive.values()) monster.root.visible = !introducing || monster.introducing;
    this.corpses = this.corpses.filter((monster) => {
      if (!monster.update(dt, viewer)) return true;
      monster.dispose();
      return false;
    });
  }

  private readonly loadBody = async (state: NetObstacleState, kind: MonsterKind): Promise<Body> => {
    const custom = resolveModelSrc(state.modelId, state.modelUrl);
    if (custom) {
      try {
        let proto = this.customBodies.get(custom);
        if (!proto) {
          proto = loadAnimatedPrefab(custom).then(({ root, clips }) => {
            normalizeCharacter(root, MONSTER_BASE_HEIGHT);
            return { scene: root, clips };
          });
          this.customBodies.set(custom, proto);
        }
        const body = await proto;
        // A mapper's own model keeps its own colours.
        return { scene: skeletonClone(body.scene), clips: body.clips };
      } catch (err) {
        console.warn('[horde] custom enemy model failed, using the default body', err);
      }
    }
    this.packBody ??= loadPackPlayerPrefab({ skipTint: true }).then(({ scene, animations }) => {
      normalizeCharacter(scene, MONSTER_BASE_HEIGHT);
      return { scene, clips: animations };
    });
    const body = await this.packBody;
    const scene = skeletonClone(body.scene);
    const worn = kind === 'boss' ? parseBossLook(state.bossLook)?.skins : undefined;
    if (worn?.length) {
      // A dressed boss keeps the skins' own colours.
      await dressBoss(scene, worn).catch((err) => console.warn('[horde] boss skin failed', err));
      return { scene, clips: body.clips };
    }
    this.paint(scene, kind, Boolean(state.elite), kind === 'boss' ? parseBossLook(state.bossLook)?.color : undefined);
    return { scene, clips: body.clips };
  };

  private paint(scene: THREE.Object3D, kind: MonsterKind, elite: boolean, tint?: number) {
    const style = MONSTER_STYLES[kind];
    const paintOne = (source: THREE.Material) => {
      const key = `${source.uuid}:${kind}:${elite ? 1 : 0}:${tint ?? ''}`;
      let mat = this.materials.get(key);
      if (!mat) {
        mat = source.clone();
        const std = mat as THREE.MeshStandardMaterial;
        std.color?.setHex(tint ?? style.color);
        // The pack body ships glossy; enemies read better matte.
        const phong = mat as THREE.MeshPhongMaterial;
        if (phong.isMeshPhongMaterial) {
          phong.specular.setHex(0x1a1a1a);
          phong.shininess = 8;
        }
        if (std.isMeshStandardMaterial) {
          std.roughness = 0.85;
          std.metalness = 0;
        }
        if (std.emissive) {
          std.emissive.setHex(elite ? ELITE_GLOW : tint ?? style.glow);
          std.emissiveIntensity = elite ? 0.8 : tint ? 0.12 : style.glowStrength;
        }
        this.materials.set(key, mat);
      }
      return mat;
    };
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      mesh.material = Array.isArray(mesh.material)
        ? mesh.material.map(paintOne)
        : paintOne(mesh.material);
    });
  }

  destroy() {
    for (const monster of this.alive.values()) monster.dispose();
    for (const monster of this.corpses) monster.dispose();
    this.alive.clear();
    this.corpses = [];
    for (const mat of this.materials.values()) mat.dispose();
    this.materials.clear();
    this.root.removeFromParent();
  }
}
