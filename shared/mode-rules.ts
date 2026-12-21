/**
 * Rule presets a plugin mode can ship: `rules: { competitive: { killLimit: 25, ... } }`.
 * They sit UNDER a map's own Settings tab values: the preset is the default for
 * maps of that mode, and a map can still override anything. Only known keys with
 * plain numbers / booleans are kept, clamped to safe ranges.
 */
export type RuleBase = 'deathrun' | 'horde' | 'competitive';
export type ModeRules = Partial<Record<RuleBase, Record<string, number | boolean>>>;

type Spec = { min: number; max: number } | 'bool';

const SPEC: Record<RuleBase, Record<string, Spec>> = {
  competitive: {
    warmupSec: { min: 0, max: 120 },
    buyTimeSec: { min: 0, max: 120 },
    roundTimeSec: { min: 15, max: 3600 },
    roundCount: { min: 1, max: 12 },
    overtimeSec: { min: 0, max: 600 },
    maxPlayersPerTeam: { min: 1, max: 8 },
    friendlyFire: 'bool',
    respawnInRound: 'bool',
    killLimit: { min: 0, max: 500 },
    hillScoreLimit: { min: 0, max: 5000 },
    flagCaptureLimit: { min: 0, max: 50 },
  },
  horde: {
    warmupSec: { min: 0, max: 120 },
    waveTimeSec: { min: 15, max: 600 },
    intermissionSec: { min: 0, max: 120 },
    maxPlayers: { min: 1, max: 4 },
    startingWave: { min: 1, max: 100 },
    totalWaves: { min: 0, max: 100 },
    waveBuyTimeSec: { min: 0, max: 120 },
    respawnOnWaveClear: 'bool',
    difficultyScale: { min: 0.25, max: 5 },
    bossEvery: { min: 0, max: 50 },
  },
  deathrun: {
    warmupSec: { min: 0, max: 120 },
    roundTimeSec: { min: 30, max: 3600 },
    maxRunners: { min: 1, max: 8 },
    trapperEnabled: 'bool',
    livesPerRunner: { min: 0, max: 20 },
    trapCooldownSec: { min: 0, max: 60 },
    checkpointRespawn: 'bool',
    allowFly: 'bool',
  },
};

export function sanitizeModeRules(raw: unknown): ModeRules | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: ModeRules = {};
  for (const base of Object.keys(SPEC) as RuleBase[]) {
    const group = (raw as Record<string, unknown>)[base];
    if (!group || typeof group !== 'object') continue;
    const clean: Record<string, number | boolean> = {};
    for (const [key, spec] of Object.entries(SPEC[base])) {
      const value = (group as Record<string, unknown>)[key];
      if (spec === 'bool') {
        if (typeof value === 'boolean') clean[key] = value;
      } else if (typeof value === 'number' && Number.isFinite(value)) {
        clean[key] = Math.min(spec.max, Math.max(spec.min, value));
      }
    }
    if (Object.keys(clean).length) out[base] = clean;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Preset first, the map's own settings win. */
export function mergeModeRules<T extends object>(
  rules: ModeRules | undefined,
  base: RuleBase,
  mapSettings: T | undefined
): T | undefined {
  const preset = rules?.[base];
  if (!preset) return mapSettings;
  return { ...preset, ...(mapSettings ?? {}) } as T;
}
