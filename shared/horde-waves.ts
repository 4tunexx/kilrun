/**
 * Horde enemy and wave rules: what each wave sends, how big and how tough every
 * enemy is. Pure, so the server runs it and the map editor can preview it.
 */

export type MonsterKind = 'basic' | 'fast' | 'brute' | 'boss' | 'runt' | 'giant';
/** What a map's monster spawn may ask for. `mixed` picks a kind per enemy. */
export type MonsterSpawnType = MonsterKind | 'mixed' | 'custom';

export interface MonsterBaseStats {
  hp: number;
  speed: number;
  damage: number;
  /** Hit / body radius at the kind's base size. */
  radius: number;
  /** Body size relative to a player. */
  size: number;
  /** Time between swings, how long a swing takes to land, and arm reach. */
  attackMs: number;
  windupMs: number;
  reach: number;
  /** Kill credits multiplier. */
  bounty: number;
}

export const MONSTER_STATS: Record<MonsterKind, MonsterBaseStats> = {
  basic: { hp: 40, speed: 2.4, damage: 12, radius: 0.5, size: 1, attackMs: 1100, windupMs: 350, reach: 0.55, bounty: 1 },
  fast: { hp: 28, speed: 3.6, damage: 9, radius: 0.42, size: 0.8, attackMs: 800, windupMs: 250, reach: 0.5, bounty: 1 },
  brute: { hp: 110, speed: 1.7, damage: 22, radius: 0.68, size: 1.35, attackMs: 1700, windupMs: 600, reach: 0.7, bounty: 2 },
  boss: { hp: 600, speed: 1.9, damage: 32, radius: 0.95, size: 1.85, attackMs: 2000, windupMs: 700, reach: 0.9, bounty: 6 },
  runt: { hp: 16, speed: 4.3, damage: 6, radius: 0.34, size: 0.6, attackMs: 700, windupMs: 220, reach: 0.45, bounty: 1 },
  giant: { hp: 240, speed: 1.3, damage: 30, radius: 0.82, size: 1.65, attackMs: 2200, windupMs: 800, reach: 0.85, bounty: 4 },
};

export const MONSTER_BASE_HEIGHT = 1.75;
export const MONSTER_MIN_SIZE = 0.5;
export const MONSTER_MAX_SIZE = 3.5;
/** Most enemies alive at once; the rest of the wave waits its turn. */
export const HORDE_MAX_ALIVE = 28;
/** A boss joins every Nth wave (and the last one). 0 turns that off. */
export const DEFAULT_BOSS_EVERY = 5;
/** Fastest an enemy gets from wave scaling alone, so players can still escape. */
const MAX_AUTO_SPEED = 4.8;

export interface WaveSpawnPoint {
  monsterType?: MonsterSpawnType;
  modelId?: string;
  modelUrl?: string;
  level?: number;
  hp?: number;
  damage?: number;
  speed?: number;
  radius?: number;
  /** Body size relative to a player; 0 = automatic. */
  size?: number;
  waveMin?: number;
  waveMax?: number;
  countPerWave?: number;
  spawnIntervalSec?: number;
}

export interface WaveGroup<P> {
  point: P;
  kind: MonsterSpawnType;
  count: number;
  intervalMs: number;
  delayMs: number;
  /** Boss stage: held back until the wave's other enemies are all dead. */
  afterClear?: boolean;
}

export interface PlanWaveInput<P> {
  wave: number;
  maxWaves: number;
  points: readonly P[];
  difficultyScale: number;
  /** Wave Anchor multiplier for this wave. */
  waveMult: number;
  players: number;
  bossEvery?: number;
  /** Share of the usual enemies on a boss wave. */
  bossCrowd?: number;
}

export const MAX_CROWD_SCALE = 7;
const MAX_DAMAGE_GROWTH = 4;

/** 4 survivors face 1.5x the enemies, a lone one 0.75x. */
export function playerFactor(players: number): number {
  return 0.5 + 0.25 * squadOf(players);
}

const squadOf = (players: number) => Math.min(8, Math.max(1, Math.floor(players) || 1));

/** How hard one enemy is for this many survivors (a full squad of 4 is the toughest). */
export function squadStrength(players: number): { hp: number; damage: number; bossHp: number } {
  const n = squadOf(players);
  return {
    hp: 0.85 + 0.1 * (n - 1),
    damage: 0.8 + 0.1 * (n - 1),
    // Bosses grow faster than anything else: four guns melt them otherwise.
    bossHp: 0.6 + 0.45 * (n - 1),
  };
}

export function isBossWave(wave: number, maxWaves: number, bossEvery = DEFAULT_BOSS_EVERY): boolean {
  if (bossEvery <= 0) return false;
  return wave % bossEvery === 0 || (wave === maxWaves && maxWaves >= 3);
}

export function eligiblePoints<P extends WaveSpawnPoint>(points: readonly P[], wave: number): P[] {
  const open = points.filter((p) => {
    const max = p.waveMax ?? 0;
    return wave >= (p.waveMin ?? 1) && (max <= 0 || wave <= max);
  });
  return open.length ? open : [...points];
}

export function planWave<P extends WaveSpawnPoint>(input: PlanWaveInput<P>): WaveGroup<P>[] {
  const { wave, waveMult, difficultyScale } = input;
  const points = eligiblePoints(input.points, wave);
  // Capped, so late levels get tougher enemies instead of an ever bigger crowd.
  const scale = Math.min(MAX_CROWD_SCALE, (1 + (wave - 1) * 0.35 * difficultyScale) * waveMult * playerFactor(input.players));
  const groups: WaveGroup<P>[] = points.map((point, i) => {
    // A plain spawner sends a mix; one with its own look or numbers sends exactly that.
    const plain = !point.modelId && !point.modelUrl && !point.hp && !point.speed && !point.damage && !point.size;
    const asked = point.monsterType ?? 'basic';
    const kind: MonsterSpawnType = asked === 'basic' && plain ? 'mixed' : asked;
    const base = point.countPerWave ?? 2;
    return {
      point,
      kind,
      // A boss spawner sends exactly as many as the mapper asked for.
      count: Math.max(1, Math.round(kind === 'boss' ? base : base * scale)),
      intervalMs: Math.max(400, (point.spawnIntervalSec ?? 1.5) * 1000),
      delayMs: i * 250,
    };
  });
  if (!isBossWave(wave, input.maxWaves, input.bossEvery) || points.length === 0) return groups;

  // A boss wave has two stages: the ordinary wave, then the boss and a smaller crowd with it.
  const bosses = groups.filter((g) => g.kind === 'boss');
  if (!bosses.length) bosses.push({ point: points[wave % points.length]!, kind: 'boss', count: 1, intervalMs: 1000, delayMs: 0 });
  const others = groups.filter((g) => g.kind !== 'boss');
  const crowd = input.bossCrowd ?? 0.35;
  const escort = crowd > 0 ? others.map((g) => ({ ...g, count: Math.max(1, Math.round(g.count * crowd)), afterClear: true })) : [];
  return [...others, ...bosses.map((g) => ({ ...g, afterClear: true })), ...escort];
}

/** Wave 1 is all Grunts; Runners join at 2, Runts at 3, Brutes at 4 and Giants at 6. */
export function pickMixedKind(wave: number, roll: number): MonsterKind {
  const brute = wave >= 4 ? Math.min(0.28, 0.08 * (wave - 3)) : 0;
  const fast = wave >= 2 ? Math.min(0.35, 0.12 * (wave - 1)) : 0;
  const runt = wave >= 3 ? Math.min(0.2, 0.06 * (wave - 2)) : 0;
  const giant = wave >= 6 ? Math.min(0.12, 0.03 * (wave - 5)) : 0;
  if (roll < brute) return 'brute';
  if (roll < brute + fast) return 'fast';
  if (roll < brute + fast + runt) return 'runt';
  if (roll < brute + fast + runt + giant) return 'giant';
  return 'basic';
}

export function eliteChance(wave: number): number {
  return wave >= 3 ? Math.min(0.18, 0.03 * (wave - 2)) : 0;
}

export interface BuiltMonster {
  kind: MonsterKind;
  /** Bigger, tougher variant of a normal enemy. */
  elite: boolean;
  level: number;
  hp: number;
  speed: number;
  damage: number;
  radius: number;
  size: number;
  height: number;
  attackMs: number;
  windupMs: number;
  reach: number;
  bounty: number;
}

export interface BuildMonsterInput {
  point: WaveSpawnPoint;
  /** Overrides the point's type (the automatic wave boss). */
  kind?: MonsterSpawnType;
  wave: number;
  difficultyScale: number;
  waveMult: number;
  players: number;
  random?: () => number;
  /** Admin-tuned numbers, over MONSTER_STATS. */
  stats?: Partial<Record<MonsterKind, Partial<MonsterBaseStats>>>;
}

export function buildMonster(input: BuildMonsterInput): BuiltMonster {
  const { point, wave, difficultyScale, waveMult } = input;
  const random = input.random ?? Math.random;
  const asked = input.kind ?? point.monsterType ?? 'basic';
  const kind: MonsterKind =
    asked === 'mixed' ? pickMixedKind(wave, random()) : asked in MONSTER_STATS ? (asked as MonsterKind) : 'basic';
  const base = { ...MONSTER_STATS[kind], ...input.stats?.[kind] };
  // An auto boss from a normal spawner keeps none of that spawner's overrides.
  const own: WaveSpawnPoint =
    kind === 'boss' && (point.monsterType ?? 'basic') !== 'boss' ? { level: point.level } : point;
  const level = Math.max(1, own.level ?? 1);
  const levelScale = 1 + (level - 1) * 0.18;
  const elite = kind !== 'boss' && random() < eliteChance(wave);
  const authoredSize = own.size && own.size > 0 ? own.size : 0;
  // No two alike: a smaller one is quicker but frailer, a bigger one slower and tougher.
  const bulk = kind === 'boss' ? 0 : random() - 0.5;
  const grown =
    base.size *
    (1 + Math.min(0.3, (level - 1) * 0.04)) *
    (1 + Math.min(0.2, (wave - 1) * 0.02)) *
    (1 + 0.24 * bulk) *
    (elite ? 1.22 : 1);
  const size = Math.min(MONSTER_MAX_SIZE, Math.max(MONSTER_MIN_SIZE, authoredSize || grown));
  const squad = squadStrength(input.players);
  const toughness =
    (1 + (wave - 1) * 0.12 * difficultyScale) *
    waveMult *
    (elite ? 1.7 : 1) *
    (kind === 'boss' ? squad.bossHp : squad.hp);
  return {
    kind,
    elite,
    level,
    hp: Math.round((own.hp && own.hp > 0 ? own.hp : base.hp * levelScale * (1 + 0.5 * bulk)) * toughness),
    speed:
      own.speed && own.speed > 0
        ? own.speed
        : Math.min(MAX_AUTO_SPEED, base.speed * (1 - 0.25 * bulk) * (1 + (wave - 1) * 0.04 * difficultyScale) * waveMult),
    damage:
      own.damage && own.damage > 0
        ? own.damage
        : Math.round(
            base.damage * levelScale * Math.min(MAX_DAMAGE_GROWTH, 1 + (wave - 1) * 0.08 * difficultyScale) * waveMult * (elite ? 1.25 : 1) *
              squad.damage
          ),
    radius: own.radius && own.radius > 0 ? own.radius : (base.radius * size) / base.size,
    size,
    height: MONSTER_BASE_HEIGHT * size,
    attackMs: base.attackMs,
    windupMs: base.windupMs,
    reach: base.reach * Math.max(1, size),
    bounty: base.bounty * (elite ? 2 : 1),
  };
}

export interface WavePreviewRow {
  wave: number;
  boss: boolean;
  enemies: number;
  /** Rough total health the squad has to chew through. */
  totalHp: number;
}

/** What each wave of a map will send, for the editor's wave table. */
export function previewWaves<P extends WaveSpawnPoint>(input: {
  points: readonly P[];
  startingWave: number;
  maxWaves: number;
  difficultyScale: number;
  players: number;
  bossEvery?: number;
  waveMult?: (wave: number) => number;
}): WavePreviewRow[] {
  const rows: WavePreviewRow[] = [];
  const last = Math.min(input.maxWaves, input.startingWave + 49);
  for (let wave = input.startingWave; wave <= last; wave++) {
    const waveMult = input.waveMult?.(wave) ?? 1;
    const groups = planWave({ ...input, wave, waveMult });
    let enemies = 0;
    let totalHp = 0;
    for (const g of groups) {
      enemies += g.count;
      // An average roll: middle size, no elite.
      const m = buildMonster({ ...input, point: g.point, kind: g.kind, wave, waveMult, random: () => 0.5 });
      totalHp += m.hp * g.count;
    }
    rows.push({ wave, boss: groups.some((g) => g.kind === 'boss'), enemies, totalHp });
  }
  return rows;
}
