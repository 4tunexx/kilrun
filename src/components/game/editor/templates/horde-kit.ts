/** What every Horde place is made playable with, and the pieces several of them share. */
import { DANGER, finishTrainingMap, skyTexture, type Kit, type Vec3 } from './training-kit';
import type { MapDocument, MapEnvironment } from '../map-document';

const HORDE_SETTINGS = {
  horde: { warmupSec: 8, waveTimeSec: 90, intermissionSec: 12, maxPlayers: 4, startingWave: 1, totalWaves: 250, waveBuyTimeSec: 10, respawnOnWaveClear: true, difficultyScale: 1, bossEvery: 5 },
};

/** Survivor spawns, the support floors, enemy spawns and things to blow up. */
export function playable(
  kit: Kit,
  monsters: [x: number, z: number, waveMin: number][],
  survivorsZ: number,
  barrels: [x: number, z: number][] = [[-8, 3], [8, 3]]
) {
  const { add, box, neon, reactive } = kit;
  [-3, -1, 1, 3].forEach((x, i) => add(`Survivor spawn ${i + 1}`, 'start', [x, 0, survivorsZ], { color: '#22c55e' }));
  monsters.forEach(([x, z, waveMin], i) => {
    const light = neon(`Enemy entrance ${i + 1}`, [x, 0.01, z], [3.6, 0.03, 3.6], DANGER, 45);
    light.glow = { enabled: true, color: DANGER, intensity: 0.5, bloom: 0.15, pulse: 'breathe', pulseSpeed: 0.3, pulsePhase: i / 4 };
    add(`Monster spawn ${i + 1}`, 'spawn_monster', [x, 0, z], {
      color: DANGER,
      monsterSpawn: { monsterType: 'mixed', size: 0, level: 1, hp: 0, damage: 0, speed: 0, radius: 0, waveMin, waveMax: 0, countPerWave: 2 + (i % 3), spawnIntervalSec: 1.5 },
    });
  });
  box('Health floor', [0, 0, survivorsZ - 4], [5, 0.08, 3], 'white', { kind: 'health_floor', healthFloor: { healPerTick: 8, intervalMs: 500, maxHealPercent: 100 } });
  box('Revive pad', [7, 0, survivorsZ - 4], [3.5, 0.1, 3], 'white', { kind: 'revive_pad', revive: { reviveTimeMs: 4000, capacity: 1 } });
  add('Wave anchor', 'wave_anchor', [0, 0, 0], { waveAnchor: { waveNumber: 1, difficultyMultiplier: 1 } });
  for (const [x, z] of barrels) reactive('Explosive barrel', 'explosive', [x, 0, z], [1, 1.3, 1], 'hazard', {}, 45);
}

/** A painted box: its own colour, no grid texture. Solid unless told otherwise. */
export const paint = (kit: Kit, name: string, pos: Vec3, size: Vec3, color: string, solid = true) =>
  kit.box(name, pos, size, 'white', {
    textureUrl: undefined,
    textureWorldScale: undefined,
    color,
    ...(solid ? {} : { solid: false, collideMaterial: 'walkthrough' as const }),
  });

/** The dark behind each sky, so the far wall fades into the same colour the sky has. */
const AIR = {
  'void-blue': { skyColor: '#141c2c', fogColor: '#131b29', horizonColor: '#263552', voidColor: '#05080f' },
  'void-red': { skyColor: '#2a1519', fogColor: '#24151a', horizonColor: '#4a232b', voidColor: '#0c0507' },
  'void-teal': { skyColor: '#13252b', fogColor: '#12222a', horizonColor: '#20434b', voidColor: '#050b0e' },
  'void-violet': { skyColor: '#1f1930', fogColor: '#1c182b', horizonColor: '#392c58', voidColor: '#08060f' },
  'void-amber': { skyColor: '#2a2018', fogColor: '#251d17', horizonColor: '#4c3924', voidColor: '#0d0906' },
} as const;

export function finishPlace(
  name: string,
  kit: Kit,
  sky: keyof typeof AIR,
  environment: Partial<MapEnvironment>
): MapDocument {
  return finishTrainingMap(name, 'horde', kit, { sky: 'custom', skyTextureUrl: skyTexture(sky), particles: 'motes', ...AIR[sky], ...environment }, HORDE_SETTINGS);
}
