import { PlatformState, ReactivePropState, type PlayerState, type RoomState } from '../schema/RoomState.js';
import { isHitByShot } from './collision.js';
import {
  blastFalloff,
  createReactiveState,
  ensureReactive,
  pushBlocked,
  reactiveHit,
  reactiveIsDown,
  reactiveStep,
  type ReactiveConfig,
  type ReactiveEvent,
  type ReactiveSource,
  type ReactiveState,
} from '../../../shared/reactive-material.js';
import type { PlayerSimScratch } from './movement.js';

/** What a room lends the host so props can hurt and shove things. */
export interface ReactiveWorld {
  players(): Iterable<PlayerState>;
  damagePlayer(player: PlayerState, amount: number): void;
  /** Hurt monsters / bots near a point (Horde). */
  damageMonstersNear?(x: number, y: number, z: number, radius: number, damage: number): void;
  /** Shove a player away from (x, y). */
  knockPlayer(player: PlayerState, fromX: number, fromY: number, force: number): void;
  /** Pads moved: rebuild the spatial index. */
  onPadsMoved(): void;
  broadcast(type: string, payload: unknown): void;
}

interface Entry {
  id: string;
  cfg: ReactiveConfig;
  st: ReactiveState;
  pads: PlatformState[];
  homes: Array<{ x: number; y: number }>;
  prop: ReactivePropState;
  cx: number;
  cy: number;
  /** Bottom and top of the whole prop. */
  zLow: number;
  zHigh: number;
  hx: number;
  hy: number;
  /** Pushed this far from where it was authored. */
  offX: number;
  offY: number;
}

export interface ReactiveBlueprint {
  entityId?: string;
  reactive?: ReactiveConfig;
}

const dist2 = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

/** Server-authoritative reaction materials for one room. */
export class ReactiveHost {
  private entries = new Map<string, Entry>();
  private state: RoomState | null = null;

  constructor(private world: ReactiveWorld) {}

  get size() {
    return this.entries.size;
  }

  /** Build the props from the map's pads. Call after the platforms are in the room state. */
  load(blueprints: ReactiveBlueprint[], state: RoomState) {
    this.state = state;
    this.entries.clear();
    while (state.reactiveProps.length > 0) state.reactiveProps.pop();
    const cfgs = new Map<string, ReactiveConfig>();
    for (const bp of blueprints) {
      if (bp.entityId && bp.reactive?.enabled && !cfgs.has(bp.entityId)) cfgs.set(bp.entityId, ensureReactive(bp.reactive));
    }
    if (cfgs.size === 0) return;
    for (const [id, cfg] of cfgs) {
      const pads = Array.from(state.platforms).filter((p) => p.entityId === id);
      if (pads.length === 0) continue;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      let zLow = Infinity;
      let zHigh = -Infinity;
      for (const p of pads) {
        minX = Math.min(minX, p.x - p.width / 2);
        maxX = Math.max(maxX, p.x + p.width / 2);
        minY = Math.min(minY, p.y - p.depth / 2);
        maxY = Math.max(maxY, p.y + p.depth / 2);
        zLow = Math.min(zLow, p.z - p.height);
        zHigh = Math.max(zHigh, p.z);
      }
      const prop = new ReactivePropState();
      prop.id = id;
      prop.phase = 'intact';
      state.reactiveProps.push(prop);
      for (const p of pads) p.fxControlled = true;
      this.entries.set(id, {
        id,
        cfg,
        st: createReactiveState(cfg),
        pads,
        homes: pads.map((p) => ({ x: p.x, y: p.y })),
        prop,
        cx: (minX + maxX) / 2,
        cy: (minY + maxY) / 2,
        zLow,
        zHigh,
        hx: (maxX - minX) / 2,
        hy: (maxY - minY) / 2,
        offX: 0,
        offY: 0,
      });
    }
  }

  private center(e: Entry) {
    return { x: e.cx + e.offX, y: e.cy + e.offY, z: (e.zLow + e.zHigh) / 2 };
  }

  private setDown(e: Entry, down: boolean) {
    for (const p of e.pads) {
      p.fxHidden = down;
      p.fxProgress = down ? 0 : 1;
    }
    e.prop.phase = down ? 'down' : e.st.phase;
  }

  private emit(e: Entry, t: string, extra: Record<string, unknown> = {}) {
    const c = this.center(e);
    this.world.broadcast('reactive', {
      t,
      id: e.id,
      kind: e.cfg.kind,
      x: c.x,
      y: c.y,
      z: c.z,
      hx: e.hx,
      hy: e.hy,
      hz: (e.zHigh - e.zLow) / 2,
      ...extra,
    });
  }

  /** A hit on a prop from a bullet, blade, blast, flame, footstep or zap. */
  hit(id: string, damage: number, source: ReactiveSource, dirX: number, dirY: number, nowMs = Date.now()) {
    const e = this.entries.get(id);
    if (!e) return;
    const events = reactiveHit(e.cfg, e.st, { damage, source, dirX, dirY, nowMs });
    if (source === 'bullet' || source === 'melee') this.emit(e, 'hit', { source });
    this.handle(e, events, dirX, dirY);
    if (!reactiveIsDown(e.st)) e.prop.phase = e.st.phase;
  }

  /** Nearest prop a shot from `shooter` reaches (after aim error), if any. */
  shoot(
    shooter: PlayerState,
    range: number,
    cone: number,
    yawOffset: number,
    pitchOffset: number,
    damage: number,
    source: ReactiveSource = 'bullet'
  ) {
    let best: Entry | null = null;
    let bestD = Infinity;
    for (const e of this.entries.values()) {
      if (reactiveIsDown(e.st)) continue;
      const c = this.center(e);
      const radius = Math.max(e.hx, e.hy);
      const ok = isHitByShot(shooter.x, shooter.y, shooter.aimAngle + yawOffset, c.x, c.y, range + radius, Math.min(cone, 0.12), {
        shooterZ: shooter.z,
        aimPitch: (shooter.aimPitch || 0) + pitchOffset,
        targetZ: e.zLow,
        targetHeight: e.zHigh - e.zLow,
        targetRadius: radius,
      });
      if (!ok) continue;
      const d = dist2(shooter.x, shooter.y, c.x, c.y);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    if (best) {
      const yaw = shooter.aimAngle + yawOffset;
      this.hit(best.id, damage, source, Math.cos(yaw), Math.sin(yaw));
    }
  }

  /** Blast / shockwave at a point: hurts props in reach (chaining when allowed). */
  blast(x: number, y: number, z: number, radius: number, damage: number, force: number, chain: boolean, skipId?: string) {
    for (const e of this.entries.values()) {
      if (e.id === skipId || reactiveIsDown(e.st)) continue;
      const c = this.center(e);
      if (Math.abs(c.z - z) > radius + (e.zHigh - e.zLow)) continue;
      const d = Math.max(0, dist2(x, y, c.x, c.y) - Math.max(e.hx, e.hy));
      if (d >= radius) continue;
      if (!chain && e.cfg.kind !== 'pushable') continue;
      const len = dist2(c.x, c.y, x, y) || 1;
      this.hit(e.id, blastFalloff(damage, radius, d) * 1.6 + 5, 'explosion', (c.x - x) / len, (c.y - y) / len);
    }
    void force;
  }

  private hurtNear(x: number, y: number, z: number, radius: number, damage: number, force = 0, falloff = false) {
    for (const p of this.world.players()) {
      if (!p.isAlive || p.hasFinished) continue;
      if (Math.abs(p.z - z) > radius + 1.5) continue;
      const d = dist2(p.x, p.y, x, y);
      if (d >= radius) continue;
      const dealt = falloff ? blastFalloff(damage, radius, d) : damage;
      if (dealt > 0) this.world.damagePlayer(p, dealt);
      if (force > 0) this.world.knockPlayer(p, x, y, force * (1 - d / radius));
    }
    this.world.damageMonstersNear?.(x, y, z, radius, falloff ? damage * 0.9 : damage);
  }

  private handle(e: Entry, events: ReactiveEvent[], dirX: number, dirY: number) {
    for (const ev of events) {
      const c = this.center(e);
      switch (ev.type) {
        case 'break':
          this.setDown(e, true);
          this.emit(e, 'break', { reason: ev.reason, dirX, dirY });
          break;
        case 'explode':
          this.emit(e, 'explode', { radius: ev.radius });
          this.hurtNear(c.x, c.y, c.z, ev.radius, ev.damage, ev.force, true);
          this.blast(c.x, c.y, c.z, ev.radius, ev.damage, ev.force, ev.chain, e.id);
          break;
        case 'ignite':
          e.prop.phase = 'burning';
          this.emit(e, 'ignite');
          break;
        case 'burn_tick': {
          const reach = Math.max(e.hx, e.hy) + 1.3;
          this.hurtNear(c.x, c.y, c.z, reach, ev.damage);
          for (const o of this.entries.values()) {
            if (o === e || o.cfg.kind !== 'flammable' || o.st.phase !== 'intact') continue;
            const oc = this.center(o);
            if (dist2(oc.x, oc.y, c.x, c.y) - Math.max(o.hx, o.hy) < reach + 0.4) this.hit(o.id, 1, 'fire', 0, 0);
          }
          break;
        }
        case 'shock': {
          const targets: Array<{ x: number; y: number; z: number }> = [];
          for (const p of this.world.players()) {
            if (!p.isAlive || dist2(p.x, p.y, c.x, c.y) >= ev.radius) continue;
            targets.push({ x: p.x, y: p.y, z: p.z + 1.1 });
          }
          this.hurtNear(c.x, c.y, c.z, ev.radius, ev.damage);
          this.emit(e, 'shock', { radius: ev.radius, targets });
          break;
        }
        case 'toxic_burst':
          e.prop.cloudUntil = Date.now() + ev.ms;
          this.emit(e, 'toxic', { radius: ev.radius, ms: ev.ms });
          break;
        case 'toxic_tick':
          this.hurtNear(c.x, c.y, c.z, ev.radius, ev.damage);
          break;
        case 'crumble_start':
          e.prop.phase = 'crumbling';
          this.emit(e, 'crumble');
          break;
        case 'push': {
          if (this.pushBlockedBy(e, ev.dx, ev.dy)) {
            e.st.velX = 0;
            e.st.velY = 0;
            break;
          }
          for (const p of e.pads) {
            p.x += ev.dx;
            p.y += ev.dy;
          }
          e.offX += ev.dx;
          e.offY += ev.dy;
          e.prop.offX = e.offX;
          e.prop.offY = e.offY;
          this.world.onPadsMoved();
          break;
        }
        case 'respawn':
          e.pads.forEach((p, i) => {
            p.x = e.homes[i]!.x;
            p.y = e.homes[i]!.y;
          });
          e.offX = 0;
          e.offY = 0;
          e.prop.offX = 0;
          e.prop.offY = 0;
          e.prop.cloudUntil = 0;
          this.setDown(e, false);
          e.prop.phase = 'intact';
          this.world.onPadsMoved();
          this.emit(e, 'respawn');
          break;
        default:
          break;
      }
    }
  }

  private pushBlockedBy(e: Entry, dx: number, dy: number): boolean {
    if (!this.state) return false;
    return pushBlocked(e.pads, dx, dy, this.state.platforms, e.id);
  }

  /** Entity ids of the props players are standing on right now. */
  standing(scratch: Map<string, PlayerSimScratch>): Set<string> {
    const out = new Set<string>();
    if (!this.state || this.entries.size === 0) return out;
    for (const s of scratch.values()) {
      const id = s.supportPadId ?? s.supportPlatformId;
      if (!id) continue;
      const pad = Array.from(this.state.platforms).find((p) => p.id === id || p.entityId === id);
      if (pad?.entityId && this.entries.has(pad.entityId)) out.add(pad.entityId);
    }
    return out;
  }

  tick(dtMs: number, nowMs: number, standing: ReadonlySet<string>) {
    if (this.entries.size === 0) return;
    for (const e of this.entries.values()) {
      const events = reactiveStep(e.cfg, e.st, dtMs / 1000, nowMs, { standingOn: standing.has(e.id) });
      if (events.length) this.handle(e, events, 0, 0);
      if (!reactiveIsDown(e.st) && e.prop.phase !== e.st.phase) e.prop.phase = e.st.phase;
    }
  }
}
