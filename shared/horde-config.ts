/**
 * Admin-editable Horde settings (SiteSettings.hordeConfigJson). Only what was
 * changed is stored, so built-in defaults still apply to everything else.
 */
import { BOSSES, BOSS_ATTACKS, type BossDef } from './horde-bosses.js';
import { HORDE_PLACES } from './horde-levels.js';
import { MONSTER_STATS, type MonsterBaseStats, type MonsterKind } from './horde-waves.js';

export interface HordeRules {
  /** A boss every Nth wave; 0 = whatever the map says. */
  bossEvery: number;
  /** 0 skips the boss introduction. */
  introSeconds: number;
  /** Share of the usual enemies that join a boss wave. */
  bossCrowd: number;
  slamRadius: number;
  fireRadius: number;
  acidRadius: number;
  summonCount: number;
  roarSeconds: number;
  huntSeconds: number;
}

export const DEFAULT_HORDE_RULES: HordeRules = {
  bossEvery: 0, introSeconds: 6.5, bossCrowd: 0.35, slamRadius: 5.5, fireRadius: 2.4,
  acidRadius: 1.7, summonCount: 3, roarSeconds: 1.2, huntSeconds: 9,
};

/** [min, max, whole numbers only] */
export const HORDE_RULE_LIMITS: Record<keyof HordeRules, [number, number, boolean]> = {
  bossEvery: [0, 50, true], introSeconds: [0, 12, false], bossCrowd: [0, 2, false], slamRadius: [1, 14, false],
  fireRadius: [0.5, 8, false], acidRadius: [0.5, 8, false], summonCount: [0, 12, true], roarSeconds: [0.2, 4, false],
  huntSeconds: [2, 60, false],
};

export type BossSettings = Pick<
  BossDef,
  'name' | 'title' | 'story' | 'color' | 'attacks' | 'hp' | 'damage' | 'pace' | 'fireballs' | 'size' | 'spikes' | 'pose' | 'modelUrl' | 'skins'
>;
export const MAX_BOSS_SKINS = 6;

export const BOSS_NUMBER_LIMITS = {
  hp: [0.1, 50, false], damage: [0.1, 20, false], pace: [0.2, 4, false], fireballs: [1, 30, true],
  size: [0.4, 3, false], spikes: [0, 24, true], pose: [-1, 6, true], color: [0, 0xffffff, true],
} as const satisfies Record<string, readonly [number, number, boolean]>;

export const MONSTER_NUMBER_LIMITS = {
  hp: [1, 100000, true], speed: [0.2, 9, false], damage: [0, 1000, true], size: [0.3, 3.5, false],
} as const satisfies Record<string, readonly [number, number, boolean]>;

export type MonsterTuning = Partial<Record<keyof typeof MONSTER_NUMBER_LIMITS, number>>;

export interface HordeConfig {
  /** Per place: a new name, or one of the admin's own Horde maps. */
  places: Record<string, { name?: string; mapId?: string }>;
  rules: HordeRules;
  /** Keyed by boss number, 1 - 50. */
  bosses: Record<string, Partial<BossSettings>>;
  monsters: Partial<Record<MonsterKind, MonsterTuning>>;
}

export const emptyHordeConfig = (): HordeConfig => ({ rules: { ...DEFAULT_HORDE_RULES }, bosses: {}, places: {}, monsters: {} });

const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

function number(value: unknown, [min, max, whole]: readonly [number, number, boolean]): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const clamped = Math.min(max, Math.max(min, value));
  return whole ? Math.round(clamped) : clamped;
}

const text = (value: unknown, max: number): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined;

function parseBoss(raw: unknown): Partial<BossSettings> {
  const b = object(raw);
  const out: Record<string, unknown> = {
    name: text(b.name, 32),
    title: text(b.title, 48),
    story: text(b.story, 140),
    modelUrl: text(b.modelUrl, 500),
    skins: Array.isArray(b.skins)
      ? b.skins.filter((s): s is string => typeof s === 'string' && /^[a-z0-9_-]{1,40}$/i.test(s)).slice(0, MAX_BOSS_SKINS)
      : undefined,
    attacks: Array.isArray(b.attacks) ? BOSS_ATTACKS.filter((a) => (b.attacks as unknown[]).includes(a)) : undefined,
  };
  for (const [key, limit] of Object.entries(BOSS_NUMBER_LIMITS)) out[key] = number(b[key], limit);
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}

/** Never throws: anything unreadable or out of range falls back or is clamped. */
export function parseHordeConfig(input: unknown): HordeConfig {
  let raw = input;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = {};
    }
  }
  const root = object(raw);
  const config = emptyHordeConfig();
  const rules = object(root.rules);
  for (const key of Object.keys(DEFAULT_HORDE_RULES) as (keyof HordeRules)[]) {
    config.rules[key] = number(rules[key], HORDE_RULE_LIMITS[key]) ?? DEFAULT_HORDE_RULES[key];
  }
  for (const [key, value] of Object.entries(object(root.bosses))) {
    const n = Number(key);
    if (!Number.isInteger(n) || n < 1 || n > BOSSES.length) continue;
    const boss = parseBoss(value);
    if (Object.keys(boss).length) config.bosses[n] = boss;
  }
  for (const { id } of HORDE_PLACES) {
    const place = object(object(root.places)[id]);
    const name = text(place.name, 32);
    const mapId = text(place.mapId, 40);
    if (name || mapId) config.places[id] = { ...(name ? { name } : {}), ...(mapId ? { mapId } : {}) };
  }
  for (const kind of Object.keys(MONSTER_STATS) as MonsterKind[]) {
    const stats = object(object(root.monsters)[kind]);
    const tuned: MonsterTuning = {};
    for (const [key, limit] of Object.entries(MONSTER_NUMBER_LIMITS)) {
      const v = number(stats[key], limit);
      if (v !== undefined) tuned[key as keyof MonsterTuning] = v;
    }
    if (Object.keys(tuned).length) config.monsters[kind] = tuned;
  }
  return config;
}

/** Boss number `n` (1-based) with the admin's changes on top. */
export function bossByNumber(config: HordeConfig, n: number): BossDef {
  const index = Math.min(BOSSES.length, Math.max(1, Math.round(n))) - 1;
  return { ...BOSSES[index]!, ...config.bosses[index + 1] };
}

export function configuredBoss(config: HordeConfig, wave: number, mapBossEvery = 5): BossDef {
  return bossByNumber(config, Math.ceil(wave / Math.max(1, config.rules.bossEvery || mapBossEvery || 5)));
}

export const monsterStats = (config: HordeConfig, kind: MonsterKind): MonsterBaseStats => ({
  ...MONSTER_STATS[kind],
  ...config.monsters[kind],
});

/** What a client needs to draw and introduce a boss, sent with the boss itself. */
export interface BossLook {
  title: string;
  story: string;
  color: number;
  spikes: number;
  pose: number;
  slamRadius: number;
  skins: string[];
  /** How long the introduction holds the fight. */
  seconds: number;
}

export const bossLookJson = (def: BossDef, rules: HordeRules): string =>
  JSON.stringify({
    title: def.title, story: def.story, color: def.color, spikes: def.spikes, pose: def.pose, slamRadius: rules.slamRadius, skins: def.skins, seconds: rules.introSeconds,
  } satisfies BossLook);

export function parseBossLook(json: string | undefined): BossLook | null {
  if (!json) return null;
  try {
    return JSON.parse(json) as BossLook;
  } catch {
    return null;
  }
}
