/**
 * Reactive materials: props that react when shot, burnt, blown up, stepped on
 * or shoved. Pure state machine (no Three.js) so Play Test, live rooms and the
 * tests all share it. The host feeds in hits and time; it gets events back and
 * decides how to show them and whom they hurt.
 */

export type ReactiveKind =
  | 'breakable'
  | 'glass'
  | 'explosive'
  | 'flammable'
  | 'pushable'
  | 'crumbling'
  | 'jelly'
  | 'metal'
  | 'electric'
  | 'toxic';

export type ReactiveSource = 'bullet' | 'melee' | 'explosion' | 'fire' | 'step' | 'shock';

export interface ReactiveConfig {
  enabled: boolean;
  kind: ReactiveKind;
  /** Hit points (breakable / glass / explosive / flammable / toxic). */
  health: number;
  /** Chunks of debris thrown when it goes. */
  debris: number;
  /** Comes back this long after breaking (0 = gone for good). */
  respawnMs: number;
  /** Blast (explosive): reach, damage at the centre, shove. */
  blastRadius: number;
  blastDamage: number;
  blastForce: number;
  /** The blast sets off / damages neighbouring reactive props. */
  chain: boolean;
  /** Fire (flammable): how long it burns, damage per second to anything close. */
  burnMs: number;
  burnDamage: number;
  /** A bullet lights it (otherwise only fire and blasts do). */
  igniteOnHit: boolean;
  /** Pushable: shove per hit, and how fast it slows. */
  pushForce: number;
  friction: number;
  /** Crumbling: warning shake before it drops. */
  crumbleDelayMs: number;
  /** Jelly: how far it wobbles (0..1). */
  wobble: number;
  /** Electric: zap reach, damage and the pause between zaps. */
  shockRadius: number;
  shockDamage: number;
  shockIntervalMs: number;
  /** Toxic: cloud reach, damage per second and lifetime. */
  cloudRadius: number;
  cloudDamage: number;
  cloudMs: number;
  /** Effect tint ('' = the kind's own colour) and strength 0..2.5. */
  color: string;
  intensity: number;
}

export interface ReactiveKindDef {
  label: string;
  blurb: string;
  /** Which settings the inspector shows for this kind. */
  fields: Array<keyof ReactiveConfig>;
  defaults: Partial<ReactiveConfig>;
}

export const REACTIVE_KIND_ORDER: ReactiveKind[] = [
  'breakable',
  'glass',
  'explosive',
  'flammable',
  'pushable',
  'crumbling',
  'jelly',
  'metal',
  'electric',
  'toxic',
];

export const REACTIVE_KINDS: Record<ReactiveKind, ReactiveKindDef> = {
  breakable: {
    label: 'Breakable',
    blurb: 'Splinters apart when shot or hit hard. Leaves nothing to collide with.',
    fields: ['health', 'debris', 'respawnMs'],
    defaults: { health: 60, debris: 14, respawnMs: 0 },
  },
  glass: {
    label: 'Glass',
    blurb: 'Cracks and shatters into shards from a single hit.',
    fields: ['health', 'debris', 'respawnMs'],
    defaults: { health: 10, debris: 26, respawnMs: 0 },
  },
  explosive: {
    label: 'Explosive',
    blurb: 'A barrel bomb: blows up in a fireball, hurts and shoves everything near, sets off its neighbours.',
    fields: ['health', 'blastRadius', 'blastDamage', 'blastForce', 'chain', 'debris', 'respawnMs'],
    defaults: { health: 40, blastRadius: 5, blastDamage: 70, blastForce: 12, chain: true, debris: 12, respawnMs: 0 },
  },
  flammable: {
    label: 'Flammable',
    blurb: 'Catches fire, burns and hurts anything close, then collapses to ash.',
    fields: ['health', 'burnMs', 'burnDamage', 'igniteOnHit', 'respawnMs'],
    defaults: { health: 50, burnMs: 5000, burnDamage: 8, igniteOnHit: true, debris: 10, respawnMs: 0 },
  },
  pushable: {
    label: 'Pushable',
    blurb: 'Gets knocked along the floor by shots, blasts and being shoved.',
    fields: ['pushForce', 'friction'],
    defaults: { pushForce: 4, friction: 3 },
  },
  crumbling: {
    label: 'Crumbling',
    blurb: 'Shakes when stepped on, then falls away. Comes back after a while.',
    fields: ['crumbleDelayMs', 'respawnMs', 'debris'],
    defaults: { crumbleDelayMs: 700, respawnMs: 4000, debris: 10 },
  },
  jelly: {
    label: 'Jelly',
    blurb: 'Wobbles and squashes when hit. Soaks up everything.',
    fields: ['wobble'],
    defaults: { wobble: 0.6 },
  },
  metal: {
    label: 'Metal plate',
    blurb: 'Sparks and rings when shot. Cannot be broken.',
    fields: [],
    defaults: { health: 0 },
  },
  electric: {
    label: 'Electric',
    blurb: 'Arcs lightning when shot or stepped on, zapping anyone close.',
    fields: ['shockRadius', 'shockDamage', 'shockIntervalMs'],
    defaults: { shockRadius: 3.5, shockDamage: 15, shockIntervalMs: 1200 },
  },
  toxic: {
    label: 'Toxic',
    blurb: 'Bursts into a poison cloud that lingers and hurts.',
    fields: ['health', 'cloudRadius', 'cloudDamage', 'cloudMs', 'debris', 'respawnMs'],
    defaults: { health: 40, cloudRadius: 4, cloudDamage: 10, cloudMs: 6000, debris: 8, respawnMs: 0 },
  },
};

const BASE: ReactiveConfig = {
  enabled: false,
  kind: 'breakable',
  health: 60,
  debris: 12,
  respawnMs: 0,
  blastRadius: 5,
  blastDamage: 70,
  blastForce: 12,
  chain: true,
  burnMs: 5000,
  burnDamage: 8,
  igniteOnHit: true,
  pushForce: 4,
  friction: 3,
  crumbleDelayMs: 700,
  wobble: 0.6,
  shockRadius: 3.5,
  shockDamage: 15,
  shockIntervalMs: 1200,
  cloudRadius: 4,
  cloudDamage: 10,
  cloudMs: 6000,
  color: '',
  intensity: 1,
};

const RANGES: Partial<Record<keyof ReactiveConfig, [number, number]>> = {
  health: [0, 1000],
  debris: [0, 40],
  respawnMs: [0, 60000],
  blastRadius: [1, 20],
  blastDamage: [0, 500],
  blastForce: [0, 40],
  burnMs: [500, 30000],
  burnDamage: [0, 100],
  pushForce: [0.5, 20],
  friction: [0.5, 12],
  crumbleDelayMs: [100, 5000],
  wobble: [0, 1],
  shockRadius: [1, 12],
  shockDamage: [0, 200],
  shockIntervalMs: [300, 5000],
  cloudRadius: [1, 12],
  cloudDamage: [0, 100],
  cloudMs: [1000, 30000],
  intensity: [0, 2.5],
};

export function reactiveKindDefaults(kind: ReactiveKind): ReactiveConfig {
  return { ...BASE, kind, ...REACTIVE_KINDS[kind].defaults };
}

/** Fill in anything missing and keep every number in range. */
export function ensureReactive(input?: Partial<ReactiveConfig> | null): ReactiveConfig {
  const kind: ReactiveKind =
    input && input.kind && input.kind in REACTIVE_KINDS ? input.kind : BASE.kind;
  const out: ReactiveConfig = { ...reactiveKindDefaults(kind), ...(input ?? {}), kind };
  for (const [key, range] of Object.entries(RANGES) as Array<[keyof ReactiveConfig, [number, number]]>) {
    const v = Number(out[key]);
    (out as unknown as Record<string, number>)[key] = Number.isFinite(v)
      ? Math.min(range[1], Math.max(range[0], v))
      : (BASE[key] as number);
  }
  out.enabled = !!out.enabled;
  out.chain = !!out.chain;
  out.igniteOnHit = !!out.igniteOnHit;
  out.color = typeof out.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(out.color) ? out.color : '';
  return out;
}

export type ReactivePhase = 'intact' | 'burning' | 'crumbling' | 'down';

export interface ReactiveState {
  hp: number;
  phase: ReactivePhase;
  phaseAt: number;
  /** Burning: next damage pulse. */
  nextTickAt: number;
  /** Pushable: velocity on the ground plane (sim units / s). */
  velX: number;
  velY: number;
  /** Jelly / metal / electric: decaying hit amount for the visual. */
  hitAmp: number;
  /** Electric: when it can zap again. */
  nextShockAt: number;
  /** Toxic cloud lifetime (while > now the cloud is out). */
  cloudUntil: number;
  nextCloudTickAt: number;
}

export function createReactiveState(cfg: ReactiveConfig): ReactiveState {
  return {
    hp: cfg.health,
    phase: 'intact',
    phaseAt: 0,
    nextTickAt: 0,
    velX: 0,
    velY: 0,
    hitAmp: 0,
    nextShockAt: 0,
    cloudUntil: 0,
    nextCloudTickAt: 0,
  };
}

export interface ReactiveHit {
  damage: number;
  source: ReactiveSource;
  /** Direction the hit travels, on the ground plane (sim x / y). */
  dirX: number;
  dirY: number;
  nowMs: number;
}

export type ReactiveEvent =
  | { type: 'hit'; source: ReactiveSource; amount: number }
  | { type: 'break'; reason: 'damage' | 'burned' | 'crumbled' }
  | { type: 'explode'; radius: number; damage: number; force: number; chain: boolean }
  | { type: 'ignite' }
  | { type: 'burn_tick'; damage: number }
  | { type: 'shock'; radius: number; damage: number }
  | { type: 'toxic_burst'; radius: number; damage: number; ms: number }
  | { type: 'toxic_tick'; radius: number; damage: number }
  | { type: 'crumble_start' }
  | { type: 'push'; dx: number; dy: number }
  | { type: 'respawn' };

/** True while the prop has no collision and no body (broken, fallen, burnt out). */
export function reactiveIsDown(state: ReactiveState): boolean {
  return state.phase === 'down';
}

function goDown(st: ReactiveState, now: number) {
  st.phase = 'down';
  st.phaseAt = now;
  st.hp = 0;
}

const TICK_MS = 250;

/** One hit from a bullet, blade, blast, flame, footstep or zap. */
export function reactiveHit(cfg: ReactiveConfig, st: ReactiveState, hit: ReactiveHit): ReactiveEvent[] {
  const ev: ReactiveEvent[] = [];
  if (st.phase === 'down') return ev;
  const now = hit.nowMs;
  const dmg = Math.max(0, hit.damage);
  ev.push({ type: 'hit', source: hit.source, amount: dmg });

  switch (cfg.kind) {
    case 'breakable':
    case 'glass': {
      if (hit.source === 'step') break;
      st.hp -= dmg;
      st.hitAmp = 1;
      if (st.hp <= 0) {
        goDown(st, now);
        ev.push({ type: 'break', reason: 'damage' });
      }
      break;
    }
    case 'explosive': {
      if (hit.source === 'step') break;
      st.hp -= dmg;
      st.hitAmp = 1;
      if (st.hp <= 0) {
        goDown(st, now);
        ev.push({ type: 'explode', radius: cfg.blastRadius, damage: cfg.blastDamage, force: cfg.blastForce, chain: cfg.chain });
        ev.push({ type: 'break', reason: 'damage' });
      }
      break;
    }
    case 'flammable': {
      if (hit.source === 'step') break;
      const lights = hit.source === 'fire' || hit.source === 'explosion' || hit.source === 'shock' || cfg.igniteOnHit;
      if (st.phase === 'intact' && lights && dmg > 0) {
        st.phase = 'burning';
        st.phaseAt = now;
        st.nextTickAt = now + TICK_MS;
        ev.push({ type: 'ignite' });
      }
      st.hp -= dmg * 0.25;
      st.hitAmp = 1;
      if (st.hp <= 0 && st.phase === 'burning') {
        goDown(st, now);
        ev.push({ type: 'break', reason: 'burned' });
      }
      break;
    }
    case 'pushable': {
      const len = Math.hypot(hit.dirX, hit.dirY) || 1;
      const kick =
        hit.source === 'explosion' ? cfg.pushForce * 2.5 : hit.source === 'step' ? cfg.pushForce * 0.5 : cfg.pushForce;
      st.velX += (hit.dirX / len) * kick;
      st.velY += (hit.dirY / len) * kick;
      st.hitAmp = 1;
      break;
    }
    case 'crumbling': {
      if (st.phase === 'intact' && (hit.source === 'step' || dmg > 0)) {
        st.phase = 'crumbling';
        st.phaseAt = now;
        ev.push({ type: 'crumble_start' });
      }
      break;
    }
    case 'jelly': {
      st.hitAmp = Math.min(1.5, st.hitAmp + 0.8);
      break;
    }
    case 'metal': {
      st.hitAmp = 1;
      break;
    }
    case 'electric': {
      st.hitAmp = 1;
      if (now >= st.nextShockAt && hit.source !== 'shock') {
        st.nextShockAt = now + cfg.shockIntervalMs;
        ev.push({ type: 'shock', radius: cfg.shockRadius, damage: cfg.shockDamage });
      }
      break;
    }
    case 'toxic': {
      if (hit.source === 'step') break;
      st.hp -= dmg;
      st.hitAmp = 1;
      if (st.hp <= 0) {
        goDown(st, now);
        st.cloudUntil = now + cfg.cloudMs;
        st.nextCloudTickAt = now + TICK_MS;
        ev.push({ type: 'toxic_burst', radius: cfg.cloudRadius, damage: cfg.cloudDamage, ms: cfg.cloudMs });
        ev.push({ type: 'break', reason: 'damage' });
      }
      break;
    }
  }
  return ev;
}

export interface ReactiveStepInput {
  /** The player is standing on this prop. */
  standingOn: boolean;
}

/** Advance time: burning, crumbling, sliding, clouds, coming back. */
export function reactiveStep(
  cfg: ReactiveConfig,
  st: ReactiveState,
  dtSeconds: number,
  nowMs: number,
  input: ReactiveStepInput
): ReactiveEvent[] {
  const ev: ReactiveEvent[] = [];
  st.hitAmp = Math.max(0, st.hitAmp - dtSeconds * 2.2);

  if (st.phase === 'burning') {
    if (nowMs >= st.nextTickAt) {
      st.nextTickAt = nowMs + TICK_MS;
      ev.push({ type: 'burn_tick', damage: cfg.burnDamage * (TICK_MS / 1000) });
    }
    if (nowMs - st.phaseAt >= cfg.burnMs) {
      goDown(st, nowMs);
      ev.push({ type: 'break', reason: 'burned' });
    }
  } else if (st.phase === 'crumbling') {
    if (nowMs - st.phaseAt >= cfg.crumbleDelayMs) {
      goDown(st, nowMs);
      ev.push({ type: 'break', reason: 'crumbled' });
    }
  } else if (st.phase === 'intact') {
    if (cfg.kind === 'crumbling' && input.standingOn) {
      st.phase = 'crumbling';
      st.phaseAt = nowMs;
      ev.push({ type: 'crumble_start' });
    }
    if (cfg.kind === 'electric' && input.standingOn && nowMs >= st.nextShockAt) {
      st.nextShockAt = nowMs + cfg.shockIntervalMs;
      st.hitAmp = 1;
      ev.push({ type: 'shock', radius: cfg.shockRadius, damage: cfg.shockDamage });
    }
    if (cfg.kind === 'pushable' && (st.velX !== 0 || st.velY !== 0)) {
      const speed = Math.hypot(st.velX, st.velY);
      const slow = Math.min(speed, cfg.friction * dtSeconds);
      const k = speed > 1e-6 ? (speed - slow) / speed : 0;
      st.velX *= k;
      st.velY *= k;
      if (Math.hypot(st.velX, st.velY) < 0.02) {
        st.velX = 0;
        st.velY = 0;
      } else {
        ev.push({ type: 'push', dx: st.velX * dtSeconds, dy: st.velY * dtSeconds });
      }
    }
  }

  if (cfg.kind === 'toxic' && st.cloudUntil > nowMs && nowMs >= st.nextCloudTickAt) {
    st.nextCloudTickAt = nowMs + TICK_MS;
    ev.push({ type: 'toxic_tick', radius: cfg.cloudRadius, damage: cfg.cloudDamage * (TICK_MS / 1000) });
  }

  if (st.phase === 'down' && cfg.respawnMs > 0 && nowMs - st.phaseAt >= cfg.respawnMs) {
    const fresh = createReactiveState(cfg);
    Object.assign(st, fresh);
    ev.push({ type: 'respawn' });
  }
  return ev;
}

/** Damage a blast of `radius` does at `distance` (full at the centre, none at the edge). */
export function blastFalloff(damage: number, radius: number, distance: number): number {
  if (distance >= radius || radius <= 0) return 0;
  const t = 1 - distance / radius;
  return damage * t * (0.35 + 0.65 * t);
}

/** The bits of a collision pad the push check needs. */
export interface PushPad {
  x: number;
  y: number;
  /** Top surface height. */
  z: number;
  width: number;
  depth: number;
  /** Thickness below the top. */
  height: number;
  rotYaw?: number;
  topOnly?: boolean;
  fxHidden?: boolean;
  entityId?: string;
}

function halfExtents(p: PushPad): { hx: number; hy: number } {
  const c = Math.abs(Math.cos(p.rotYaw ?? 0));
  const s = Math.abs(Math.sin(p.rotYaw ?? 0));
  return { hx: (p.width * c + p.depth * s) / 2, hy: (p.width * s + p.depth * c) / 2 };
}

/**
 * Would shoving this prop's pads by (dx, dy) push them into something solid?
 * Floors under it (and other props' tops it rests on) never block.
 */
export function pushBlocked(mine: PushPad[], dx: number, dy: number, others: Iterable<PushPad>, entityId: string): boolean {
  const skin = 0.03;
  for (const m of mine) {
    const mh = halfExtents(m);
    const mTop = m.z;
    const mBottom = m.z - m.height;
    for (const o of others) {
      if (o.entityId === entityId || o.topOnly || o.fxHidden) continue;
      const oTop = o.z;
      const oBottom = o.z - o.height;
      // Something we stand on, or that hangs well above us, is not in the way.
      if (oTop <= mBottom + 0.12 || oBottom >= mTop - 0.05) continue;
      const oh = halfExtents(o);
      if (
        Math.abs(m.x + dx - o.x) < mh.hx + oh.hx - skin &&
        Math.abs(m.y + dy - o.y) < mh.hy + oh.hy - skin
      ) {
        return true;
      }
    }
  }
  return false;
}
