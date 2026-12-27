/** A Horde boss's moves. All from its own body: no guns. */
import type { BossDef } from '../../../shared/horde-bosses.js';

export type BossPower = '' | 'slam' | 'charge' | 'summon' | 'storm' | 'acid' | 'fissure' | 'roar' | 'leap' | 'enraged';

export const SLAM_RADIUS = 5.5;
export const SLAM_WINDUP_MS = 1100;
/** Jump higher than this as it lands and the shockwave passes under you. */
export const SLAM_DODGE_HEIGHT = 0.7;
export const SUMMON_COUNT = 3;
export const FIRE_RADIUS = 2.4;
export const ACID_RADIUS = 1.7;
/** Head up, arms wide, shaking: the warning before a leap. */
export const ROAR_MS = 1200;
export const LEAP_MS = 900;
const LEAP_HEIGHT = 7;
/** How long one player stays the boss's quarry. */
export const HUNT_MS = 9000;
const CHARGE_MS = 1300;
/** Health fractions at which help is called. */
const SUMMON_AT = [0.66, 0.33];
const EVERY_MS: Record<Exclude<BossPower, '' | 'enraged' | 'summon' | 'roar'>, number> = {
  slam: 9000, charge: 8000, storm: 11000, acid: 5000, fissure: 9000, leap: 10000,
};

/** A marked patch of floor that hurts when its time comes. */
export interface DangerZone {
  /** 'slam' only marks where the boss will land. */
  kind: 'fire' | 'acid' | 'slam';
  x: number;
  y: number;
  radius: number;
  delayMs: number;
  /** Multiplies the boss's hit damage. */
  damage: number;
}

/** What an admin can tune about boss moves. */
export interface BossTuning {
  slamRadius: number;
  fireRadius: number;
  acidRadius: number;
  summonCount: number;
  roarSeconds: number;
}

const DEFAULT_TUNING: BossTuning = {
  slamRadius: SLAM_RADIUS, fireRadius: FIRE_RADIUS, acidRadius: ACID_RADIUS, summonCount: SUMMON_COUNT, roarSeconds: ROAR_MS / 1000,
};

export interface BossMind {
  ready: Partial<Record<BossPower, number>>;
  nextCastAt: number;
  casting: BossPower;
  castUntil: number;
  /** When the slam in progress lands; 0 = none. */
  slamAt: number;
  chargeUntil: number;
  summons: number;
  leap: { fromX: number; fromY: number; x: number; y: number; jumpAt: number; landAt: number } | null;
  prey: string;
  preyUntil: number;
}

export const newBossMind = (clock: number): BossMind => ({
  ready: {}, nextCastAt: clock + 3000, casting: '', castUntil: 0, slamAt: 0, chargeUntil: 0, summons: 0, leap: null, prey: '', preyUntil: 0,
});

/** The player the boss is after. It tires of one and picks another, at random. */
export function huntTarget(mind: BossMind, clock: number, ids: string[], random: () => number = Math.random, huntMs = HUNT_MS): string {
  if (!ids.length) return (mind.prey = '');
  if (clock >= mind.preyUntil || !ids.includes(mind.prey)) {
    const others = ids.filter((id) => id !== mind.prey);
    const pool = others.length ? others : ids;
    mind.prey = pool[Math.floor(random() * pool.length)]!;
    mind.preyUntil = clock + huntMs;
  }
  return mind.prey;
}

export interface BossTurn {
  power: BossPower;
  /** Stand still while winding up. */
  rooted: boolean;
  slamLands: boolean;
  summon: number;
  speed: number;
  cooldown: number;
  zones: DangerZone[];
  /** Where a leaping boss is, and how high. */
  move?: { x: number; y: number; lift: number };
}

type Point = { x: number; y: number };

export function tickBoss(
  mind: BossMind,
  def: BossDef,
  clock: number,
  hpFraction: number,
  self: Point,
  targets: Point[],
  random: () => number = Math.random,
  tuning: BossTuning = DEFAULT_TUNING
): BossTurn {
  const roarMs = tuning.roarSeconds * 1000;
  const enraged = hpFraction <= 0.3;
  const turn: BossTurn = {
    power: enraged ? 'enraged' : '', rooted: false, slamLands: false, summon: 0,
    speed: enraged ? 1.35 : 1, cooldown: enraged ? 0.7 : 1, zones: [],
  };
  if (def.attacks.includes('summon') && mind.summons < SUMMON_AT.length && hpFraction <= SUMMON_AT[mind.summons]!) {
    mind.summons += 1;
    mind.casting = 'summon';
    mind.castUntil = clock + 1500;
    turn.summon = tuning.summonCount;
  }
  if (mind.leap) {
    const l = mind.leap;
    turn.rooted = true;
    if (clock < l.jumpAt) {
      turn.power = 'roar';
      return turn;
    }
    const t = Math.min(1, (clock - l.jumpAt) / (l.landAt - l.jumpAt));
    turn.power = 'leap';
    turn.move = { x: l.fromX + (l.x - l.fromX) * t, y: l.fromY + (l.y - l.fromY) * t, lift: Math.sin(Math.PI * t) * LEAP_HEIGHT };
    if (t >= 1) {
      mind.leap = null;
      turn.slamLands = true;
    }
    return turn;
  }
  if (mind.slamAt) {
    turn.rooted = true;
    turn.power = 'slam';
    if (clock >= mind.slamAt) {
      mind.slamAt = 0;
      turn.slamLands = true;
    }
    return turn;
  }
  if (clock < mind.chargeUntil) {
    turn.power = 'charge';
    turn.speed *= 3;
    return turn;
  }
  if (clock < mind.castUntil) turn.power = mind.casting;

  let dist = Infinity;
  let near: Point | null = null;
  for (const t of targets) {
    const d = Math.hypot(t.x - self.x, t.y - self.y);
    if (d < dist) {
      dist = d;
      near = t;
    }
  }
  if (!near || clock < mind.nextCastAt) return turn;
  // Charges, leaps and fissures go for the hunted player, who is listed first.
  const prey = targets[0]!;
  const preyDist = Math.hypot(prey.x - self.x, prey.y - self.y);

  const usable = def.attacks.filter((a): a is keyof typeof EVERY_MS => {
    if (a === 'summon' || (mind.ready[a] ?? 0) > clock) return false;
    if (a === 'slam') return dist <= tuning.slamRadius - 1;
    if (a === 'charge') return preyDist > 6 && preyDist < 20;
    if (a === 'leap') return preyDist > 3 && preyDist < 30;
    if (a === 'acid') return dist > 2 && dist < 24;
    return dist < 24;
  });
  if (!usable.length) return turn;
  const attack = usable[Math.floor(random() * usable.length)]!;
  const pace = def.pace * turn.cooldown;
  mind.ready[attack] = clock + EVERY_MS[attack] * pace;
  mind.nextCastAt = clock + 2800 * pace;
  mind.casting = attack;
  mind.castUntil = clock + 1500;
  turn.power = attack;

  if (attack === 'leap') {
    mind.leap = { fromX: self.x, fromY: self.y, x: prey.x, y: prey.y, jumpAt: clock + roarMs, landAt: clock + roarMs + LEAP_MS };
    turn.rooted = true;
    turn.power = 'roar';
    turn.zones.push({ kind: 'slam', x: prey.x, y: prey.y, radius: tuning.slamRadius, delayMs: roarMs + LEAP_MS, damage: 0 });
  } else if (attack === 'slam') {
    mind.slamAt = clock + SLAM_WINDUP_MS;
    turn.rooted = true;
  } else if (attack === 'charge') {
    mind.chargeUntil = clock + CHARGE_MS;
    turn.speed *= 3;
  } else if (attack === 'storm') {
    // One on each player, the rest scattered around them, landing one after another.
    for (let i = 0; i < def.fireballs; i++) {
      const t = targets[i % targets.length]!;
      const spread = i < targets.length ? 0 : 2 + random() * 5;
      const angle = random() * Math.PI * 2;
      turn.zones.push({
        kind: 'fire', x: t.x + Math.cos(angle) * spread, y: t.y + Math.sin(angle) * spread,
        radius: tuning.fireRadius, delayMs: 1500 + i * 180, damage: 0.8,
      });
    }
  } else if (attack === 'acid') {
    for (const t of targets.slice(0, 4)) {
      turn.zones.push({ kind: 'acid', x: t.x, y: t.y, radius: tuning.acidRadius, delayMs: 900, damage: 0.55 });
    }
  } else {
    // A line of bursts running from the boss through its nearest target.
    const ux = (prey.x - self.x) / (preyDist || 1);
    const uy = (prey.y - self.y) / (preyDist || 1);
    for (let i = 1; i <= 6; i++) {
      turn.zones.push({
        kind: 'fire', x: self.x + ux * i * 3, y: self.y + uy * i * 3,
        radius: 1.7, delayMs: 800 + i * 160, damage: 0.9,
      });
    }
  }
  return turn;
}
