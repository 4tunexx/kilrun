import * as THREE from 'three';
import {
  blastFalloff,
  createReactiveState,
  reactiveHit,
  reactiveIsDown,
  reactiveStep,
  type ReactiveConfig,
  type ReactiveEvent,
  type ReactiveSource,
  type ReactiveState,
} from '@shared/reactive-material';
import { ReactiveFx, type FxBox } from '../effects/reactive-fx';

/** What the director needs from the game it runs inside (Play Test today). */
export interface ReactiveHost {
  fx: ReactiveFx;
  /** Player feet, world space (y up). */
  playerPos(): THREE.Vector3;
  damagePlayer(amount: number): void;
  /** Shove the player away from `from` (world space). */
  knockPlayer(from: THREE.Vector3, force: number): void;
  /** Hurt practice bots near a point; returns nothing, the host shows the numbers. */
  damageBotsNear(center: THREE.Vector3, radius: number, damage: number, force: number): void;
  /** Take the prop's collision away (true) or give it back (false). */
  setPassThrough(entityId: string, passThrough: boolean): void;
  /** The prop was shoved: move its collision by this much (world space dx / dz). False = a wall is in the way. */
  movePads(entityId: string, dx: number, dz: number): boolean;
  /** Bullets and the camera should (not) see this prop any more. */
  setCollidable(root: THREE.Object3D, on: boolean): void;
  playSound(key: string): void;
}

interface Entry {
  id: string;
  root: THREE.Object3D;
  cfg: ReactiveConfig;
  st: ReactiveState;
  baseScale: THREE.Vector3;
  basePos: THREE.Vector3;
  homePos: THREE.Vector3;
  box: THREE.Box3;
  nextSparkAt: number;
}

const tmpBox = new THREE.Box3();
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();

function fxBox(root: THREE.Object3D, out: THREE.Box3): FxBox {
  root.updateMatrixWorld(true);
  out.setFromObject(root);
  const center = out.getCenter(new THREE.Vector3());
  const size = out.getSize(new THREE.Vector3());
  return { center, size };
}

/** Runs every reactive prop in the scene: takes hits, plays effects, hurts what is near. */
export class ReactiveDirector {
  private entries = new Map<string, Entry>();
  constructor(private host: ReactiveHost) {}

  get size() {
    return this.entries.size;
  }

  has(id: string) {
    return this.entries.has(id);
  }

  attach(id: string, root: THREE.Object3D, cfg: ReactiveConfig) {
    this.entries.set(id, {
      id,
      root,
      cfg,
      st: createReactiveState(cfg),
      baseScale: root.scale.clone(),
      basePos: root.position.clone(),
      homePos: root.position.clone(),
      box: new THREE.Box3().setFromObject(root),
      nextSparkAt: 0,
    });
  }

  /** The id of the reactive prop this object belongs to, or null. */
  idOf(obj: THREE.Object3D | null): string | null {
    for (let o: THREE.Object3D | null = obj; o; o = o.parent) {
      const id = o.userData?.entityId as string | undefined;
      if (id && this.entries.has(id)) return id;
    }
    return null;
  }

  /** A bullet, blade, blast or flame touches a prop. */
  hit(id: string, damage: number, source: ReactiveSource, point: THREE.Vector3, dir: THREE.Vector3) {
    const e = this.entries.get(id);
    if (!e) return;
    const events = reactiveHit(e.cfg, e.st, {
      damage,
      source,
      dirX: dir.z,
      dirY: dir.x,
      nowMs: performance.now(),
    });
    if (source === 'bullet' || source === 'melee') this.host.fx.impact(e.cfg.kind, point, e.cfg.color);
    this.handle(e, events, dir);
  }

  /** Melee: every reactive prop in reach in front of `from`. */
  hitNear(from: THREE.Vector3, forward: THREE.Vector3, reach: number, damage: number) {
    for (const e of this.entries.values()) {
      if (reactiveIsDown(e.st)) continue;
      e.root.updateMatrixWorld(true);
      tmpBox.setFromObject(e.root);
      if (tmpBox.isEmpty()) continue;
      tmpBox.clampPoint(from, tmpA);
      const d = tmpA.distanceTo(from);
      if (d > reach) continue;
      tmpB.copy(tmpA).sub(from).setY(0);
      if (tmpB.lengthSq() > 1e-4 && tmpB.normalize().dot(forward) < 0.3) continue;
      this.hit(e.id, damage, 'melee', tmpA.clone(), forward);
    }
  }

  /** A blast at `center` hurts and (optionally) chains to every reactive prop in reach. */
  blast(center: THREE.Vector3, radius: number, damage: number, force: number, chain: boolean, skipId?: string) {
    const host = this.host;
    host.damageBotsNear(center, radius, damage, force);
    const pp = host.playerPos();
    const dist = pp.distanceTo(center);
    const hurt = blastFalloff(damage, radius, dist);
    if (hurt > 0) {
      host.damagePlayer(hurt);
      host.knockPlayer(center, force * (1 - dist / radius));
    }
    this.blastProps(center, radius, damage, chain, skipId);
  }

  /** Only the props in reach take the hit (a power's shockwave hurts everyone else its own way). */
  blastProps(center: THREE.Vector3, radius: number, damage: number, chain: boolean, skipId?: string) {
    for (const e of this.entries.values()) {
      if (e.id === skipId || reactiveIsDown(e.st)) continue;
      e.root.updateMatrixWorld(true);
      tmpBox.setFromObject(e.root);
      tmpBox.clampPoint(center, tmpA);
      const d = tmpA.distanceTo(center);
      if (d >= radius) continue;
      // Pushables always get shoved; the rest only when the blast chains.
      if (!chain && e.cfg.kind !== 'pushable') continue;
      tmpB.copy(tmpA).sub(center).setY(0);
      if (tmpB.lengthSq() < 1e-6) tmpB.set(0, 0, 1);
      tmpB.normalize();
      this.hit(e.id, blastFalloff(damage, radius, d) * 1.6 + 5, 'explosion', tmpA.clone(), tmpB.clone());
    }
  }

  private handle(e: Entry, events: ReactiveEvent[], dir: THREE.Vector3) {
    const host = this.host;
    const fx = host.fx;
    for (const ev of events) {
      switch (ev.type) {
        case 'hit':
          if (e.cfg.kind === 'metal') host.playSound('hit_metal');
          break;
        case 'break': {
          const box = fxBox(e.root, e.box);
          const kind = e.cfg.kind;
          const exploded = kind === 'explosive';
          if (!exploded) fx.debris(kind, box, e.cfg.debris, dir, e.cfg.color, e.cfg.intensity);
          else fx.debris(kind, box, e.cfg.debris, dir, '', e.cfg.intensity);
          if (kind === 'flammable' && ev.reason === 'burned') fx.dust(box, 14);
          if (!exploded) host.playSound(kind === 'glass' ? 'prop_glass' : 'prop_break');
          this.setDown(e, true);
          break;
        }
        case 'explode': {
          const box = fxBox(e.root, e.box);
          const at = box.center.clone();
          fx.explosion(at, ev.radius, e.cfg.color, e.cfg.intensity);
          host.playSound('prop_explode');
          this.blast(at, ev.radius, ev.damage, ev.force, ev.chain, e.id);
          break;
        }
        case 'ignite':
          host.playSound('hit_metal');
          break;
        case 'burn_tick': {
          const box = fxBox(e.root, e.box);
          const reach = Math.max(box.size.x, box.size.z) * 0.5 + 1.3;
          if (host.playerPos().distanceTo(box.center) < reach + box.size.y * 0.5) host.damagePlayer(ev.damage);
          host.damageBotsNear(box.center, reach, ev.damage, 0);
          // Fire jumps to flammable neighbours.
          for (const o of this.entries.values()) {
            if (o === e || o.cfg.kind !== 'flammable' || o.st.phase !== 'intact') continue;
            tmpBox.setFromObject(o.root);
            if (tmpBox.distanceToPoint(box.center) < reach + 0.4) this.hit(o.id, 1, 'fire', box.center.clone(), dir);
          }
          break;
        }
        case 'shock': {
          const box = fxBox(e.root, e.box);
          const top = box.center.clone().setY(box.center.y + box.size.y / 2);
          const pp = host.playerPos();
          if (pp.distanceTo(box.center) < ev.radius) {
            fx.arc(top, pp.clone().setY(pp.y + 1.1), e.cfg.color);
            host.damagePlayer(ev.damage);
          }
          for (let i = 0; i < 3; i++) {
            const a = Math.random() * Math.PI * 2;
            fx.arc(top, top.clone().add(new THREE.Vector3(Math.cos(a) * ev.radius * 0.7, -box.size.y * 0.3 + Math.random() * 0.8, Math.sin(a) * ev.radius * 0.7)), e.cfg.color);
          }
          host.damageBotsNear(box.center, ev.radius, ev.damage, 0);
          host.playSound('prop_zap');
          break;
        }
        case 'toxic_burst': {
          const box = fxBox(e.root, e.box);
          fx.pulse(box.center.clone().setY(box.center.y - box.size.y / 2), ev.radius, 0x9dff3a);
          host.playSound('prop_break');
          break;
        }
        case 'toxic_tick': {
          const box = e.box;
          const c = box.getCenter(tmpA);
          if (host.playerPos().distanceTo(c) < ev.radius) host.damagePlayer(ev.damage);
          host.damageBotsNear(c.clone(), ev.radius, ev.damage, 0);
          break;
        }
        case 'crumble_start': {
          const box = fxBox(e.root, e.box);
          fx.dust(box, 8);
          host.playSound('prop_break');
          break;
        }
        case 'push': {
          // World: sim x = three z, sim y = three x.
          if (!host.movePads(e.id, ev.dy, ev.dx)) {
            e.st.velX = 0;
            e.st.velY = 0;
            break;
          }
          e.root.position.x += ev.dy;
          e.root.position.z += ev.dx;
          e.basePos.x += ev.dy;
          e.basePos.z += ev.dx;
          if (Math.random() < 0.4) fx.dust(fxBox(e.root, e.box), 1);
          break;
        }
        case 'respawn': {
          this.setDown(e, false);
          const box = fxBox(e.root, e.box);
          fx.pulse(box.center.clone().setY(box.center.y - box.size.y / 2), Math.max(box.size.x, box.size.z), 0xffffff);
          break;
        }
      }
    }
  }

  private setDown(e: Entry, down: boolean) {
    e.root.visible = !down;
    this.host.setPassThrough(e.id, down);
    this.host.setCollidable(e.root, !down);
    if (!down) {
      e.root.position.copy(e.basePos);
      e.root.scale.copy(e.baseScale);
    }
  }

  /** `standing` = ids of props the player is standing on right now. */
  update(dt: number, nowMs: number, standing: ReadonlySet<string>) {
    const fx = this.host.fx;
    for (const e of this.entries.values()) {
      const events = reactiveStep(e.cfg, e.st, dt, nowMs, { standingOn: standing.has(e.id) });
      if (events.length) this.handle(e, events, tmpB.set(0, 0, 0));

      if (e.st.phase === 'burning') {
        fx.fire(fxBox(e.root, e.box), dt, e.cfg.color, e.cfg.intensity);
      }
      if (e.cfg.kind === 'toxic' && e.st.cloudUntil > nowMs) {
        const box = e.box;
        fx.cloud(box.getCenter(tmpA).clone(), e.cfg.cloudRadius, dt, e.cfg.color, e.cfg.intensity);
      }
      if (e.cfg.kind === 'electric' && e.st.phase === 'intact' && nowMs >= e.nextSparkAt) {
        e.nextSparkAt = nowMs + 500 + Math.random() * 900;
        const box = fxBox(e.root, e.box);
        fx.sparks(box.center.clone().setY(box.center.y + box.size.y / 2), 0x7fd8ff, 3, 0.5);
      }

      if (reactiveIsDown(e.st)) continue;
      // Visual feedback on the model itself.
      const amp = e.st.hitAmp;
      const t = nowMs / 1000;
      if (e.cfg.kind === 'jelly') {
        const w = e.cfg.wobble * amp * Math.sin(t * 24);
        e.root.scale.set(e.baseScale.x * (1 + w * 0.22), e.baseScale.y * (1 - w * 0.3), e.baseScale.z * (1 + w * 0.22));
      } else if (e.st.phase === 'crumbling') {
        const p = Math.min(1, (nowMs - e.st.phaseAt) / Math.max(1, e.cfg.crumbleDelayMs));
        const s = 0.02 + p * 0.07;
        e.root.position.set(e.basePos.x + (Math.random() - 0.5) * s, e.basePos.y - p * 0.05, e.basePos.z + (Math.random() - 0.5) * s);
        if (Math.random() < dt * 8) fx.dust(fxBox(e.root, e.box), 1);
      } else if (e.cfg.kind === 'metal' || e.cfg.kind === 'electric' || e.cfg.kind === 'pushable') {
        const s = amp * 0.015;
        e.root.position.set(e.basePos.x + (Math.random() - 0.5) * s, e.basePos.y, e.basePos.z + (Math.random() - 0.5) * s);
      } else if (e.st.phase === 'burning') {
        const j = 0.004;
        e.root.position.set(e.basePos.x + (Math.random() - 0.5) * j, e.basePos.y, e.basePos.z + (Math.random() - 0.5) * j);
      } else if (amp > 0) {
        const s = amp * 0.02;
        e.root.position.set(e.basePos.x + (Math.random() - 0.5) * s, e.basePos.y, e.basePos.z + (Math.random() - 0.5) * s);
      }
    }
  }

  /** Put every prop back as it was authored (editor preview). */
  reset() {
    for (const e of this.entries.values()) {
      e.root.visible = true;
      e.root.position.copy(e.homePos);
      e.root.scale.copy(e.baseScale);
      e.basePos.copy(e.homePos);
    }
  }

  clear() {
    this.entries.clear();
  }
}
