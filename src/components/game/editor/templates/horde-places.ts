/**
 * The places of the Horde campaign. Each is a walled arena: survivors start in the
 * south, enemies come from four points, and there is a way up on both sides.
 */
import { HORDE_PLACES } from '@shared/horde-levels';
import type { MapDocument } from '../map-document';
import { crane, skyline, windowWall } from './training-architecture';
import { ACCENT, DANGER, createKit, facing, finishTrainingMap, skyTexture, type Kit, type Vec3 } from './training-kit';
import { arenaWalls, jumpPad } from './training-maps';

/** Survivor spawns, the support floors, enemy spawns and things to blow up. */
function playable(kit: Kit, monsters: [number, number, number][], survivorsZ: number) {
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
  for (const x of [-8, 8]) reactive('Explosive barrel', 'explosive', [x, 0, 3], [1, 1.3, 1], 'hazard', {}, 45);
}

const HORDE_SETTINGS = {
  horde: { warmupSec: 8, waveTimeSec: 90, intermissionSec: 12, maxPlayers: 4, startingWave: 1, totalWaves: 250, waveBuyTimeSec: 10, respawnOnWaveClear: true, difficultyScale: 1, bossEvery: 5 },
};

/** Prison: two cell blocks facing a yard, walkways over the cells, a guard post in the middle. */
export function createHordePrisonMap(): MapDocument {
  const kit = createKit();
  const { box, floor, stairs, neon, lamp, perch, prop } = kit;
  const HALF_X = 22;
  const HALF_Z = 24;
  floor('Yard floor', 0, 0, HALF_X * 2, HALF_Z * 2, 'grey');
  arenaWalls(kit, HALF_X, HALF_Z, 6);

  /** A barred cell front: round bars you can shoot between. */
  const bars = (x: number, z: number, run: number) => {
    for (let dz = -run / 2; dz <= run / 2 + 0.01; dz += 0.6) box('Cell bar', [x, 0, z + dz], [0.12, 2.6, 0.12], 'dark');
    box('Bar rail', [x, 2.6, z], [0.2, 0.2, run + 0.2], 'dark');
  };

  for (const side of [-1, 1]) {
    // Five cells a side; every front is half bars, half open door.
    for (let i = 0; i <= 5; i += 1) box('Cell wall', [side * 19.5, 0, -15 + i * 6], [5, 2.8, 0.4], 'brick');
    for (let i = 0; i < 5; i += 1) {
      const z = -12 + i * 6;
      bars(side * 17, z - 1.6, 2.2);
      box('Bunk', [side * 21, 0, z], [1.2, 0.6, 2.4], 'dark');
      neon('Cell light', [side * 21.7, 2.3, z], [0.06, 0.1, 1.2], '#cfd8dc');
    }
    // The walkway on the cell roofs: stairs at the south end, a jump pad half way.
    floor('Walkway', side * 18.5, 0, 7, 30.4, 'white', 3.2);
    box('Walkway rail', [side * 15.15, 3.2, 7], [0.2, 0.9, 16], 'dark');
    stairs('Walkway stairs', side * 18.5, -20.7, '+z', 3, 9, 'grey');
    jumpPad(kit, side * 12.6, 0, 13);
    lamp([side * 18, 5, 0], '#cfd8dc', 0.9, 16);
  }

  // Guard post: a low deck with a roofed lookout above it.
  box('Guard deck', [0, 0, 2], [8, 1.4, 7], 'white');
  stairs('Deck stairs south', 0, -3.9, '+z', 3, 4, 'grey');
  stairs('Deck stairs north', 0, 7.9, '-z', 3, 4, 'grey');
  for (const x of [-3.6, 3.6]) for (const z of [-1.1, 5.1]) box('Post pillar', [x, 1.4, z], [0.4, 3, 0.4], 'dark');
  floor('Lookout roof', 0, 2, 8.4, 7.4, 'dark', 4.9);
  neon('Post light', [0, 4.35, 2], [2, 0.06, 2], '#ffe2a8');
  lamp([0, 4, 2], '#ffe2a8', 1.5, 22);

  // Mess tables and crates for cover in the yard.
  for (const x of [-9, 9]) for (const z of [-8, 11]) {
    box('Mess table', [x, 0, z], [3.6, 0.9, 1.4], 'dark');
    box('Bench', [x, 0, z - 1.4], [3.6, 0.5, 0.5], 'grey');
    box('Bench', [x, 0, z + 1.4], [3.6, 0.5, 0.5], 'grey');
  }
  for (const x of [-6, 6]) prop('barrier-concrete', [x, 0, -13], facing(x, -13), [3, 1.1, 1]);
  windowWall(kit, -8, 19, 7, 'x', 'brick');
  windowWall(kit, 8, 19, 7, 'x', 'brick');
  perch('Gate balcony', 0, 22, 9, 3, 3.2, ACCENT);
  stairs('Gate stairs', -9.9, 22, '+x', 2.4, 9, 'grey');

  playable(kit, [[-10, 21.5, 1], [10, 21.5, 1], [-13, -4, 3], [13, 4, 5]], -16);
  skyline(kit, HALF_X, HALF_Z, 14);
  for (const z of [-HALF_Z, HALF_Z]) for (const x of [-HALF_X, HALF_X]) lamp([x * 0.9, 7, z * 0.9], '#aab8c8', 0.8, 18);

  return finishTrainingMap(
    'Prison',
    'horde',
    kit,
    {
      sky: 'custom', skyTextureUrl: skyTexture('moonlit'), skyColor: '#1c2633', fogColor: '#1d242d', fogDensity: 0.012, horizonColor: '#2b3a4c', voidColor: '#0a0e14',
      ambientIntensity: 0.8, sunIntensity: 0.9, sunColor: '#cdd9ea',
    },
    HORDE_SETTINGS
  );
}

/** Construction site: a half-built frame with three storeys, containers and a crane. */
export function createHordeConstructionMap(): MapDocument {
  const kit = createKit();
  const { box, floor, stairs, neon, lamp, perch, prop } = kit;
  const HALF = 24;
  floor('Site ground', 0, 0, HALF * 2, HALF * 2, 'grey');
  arenaWalls(kit, HALF, HALF, 3);
  const steel = (pos: Vec3, size: Vec3) => box('Steel', pos, size, 'dark');

  // The frame: first floor at 2.8 m, a smaller second floor at 5.6 m.
  for (const x of [-7, 0, 7]) for (const z of [-1, 9]) steel([x, 0, z], [0.45, 8, 0.45]);
  for (const z of [-1, 9]) for (const y of [2.3, 5.1, 7.6]) steel([0, y, z], [14.4, 0.35, 0.35]);
  floor('First floor', 0, 4, 14, 8, 'white', 2.8);
  floor('Second floor', 4, 4, 6, 8, 'white', 5.6);
  stairs('Stairs up', -11.8, 2, '+x', 2.6, 8, 'grey');
  jumpPad(kit, -2, 4, 13, 2.8);
  jumpPad(kit, 10.6, 4, 13);
  for (const z of [0.2, 7.8]) neon('Edge tape', [0, 2.62, z], [14, 0.1, 0.06], '#b59a52');

  // Containers to climb and hide between.
  prop('container-big', [-15, 0, 13], 0);
  prop('container-long', [-15, 0, 5.5], 90);
  prop('container-long', [15, 0, -8], 0);
  prop('container-small', [15, 0, 14], 90);
  prop('container-small', [12.6, 0, 14], 90);
  stairs('Crate steps', 10, -8, '+x', 2, 6, 'grey');

  // Loose material.
  for (const [x, z] of [[-9, -8], [-6, -10], [8, 17], [-4, 16]] as const) {
    prop('pallet', [x, 0, z], 90);
    prop('crate', [x, 0.28, z]);
  }
  for (const [x, z] of [[18, 3], [18.6, 4.6], [-19, -12], [3, -9]] as const) prop('drum', [x, 0, z]);
  for (const x of [-4, 4]) prop('barrier-traffic', [x, 0, -13], facing(x, -13));
  prop('sandbags', [13, 0, 4], 0);
  prop('water-tower', [33, 0, 30], 0, undefined, { solid: false, collideMaterial: 'walkthrough' });
  perch('Hoist platform', -18, -3, 5, 5, 3.2, ACCENT);
  stairs('Hoist stairs', -18, -10.9, '+z', 2.4, 9, 'grey');

  crane(kit, -30, 22, 20, -35, 2);
  crane(kit, 31, -24, 17, 140, -1.6);
  skyline(kit, HALF, HALF, 15);

  // Work lights.
  for (const [x, z] of [[-12, -12], [12, -12], [-12, 18], [12, 18]] as const) {
    steel([x, 0, z], [0.25, 4.5, 0.25]);
    neon('Work light', [x, 4.5, z], [0.9, 0.35, 0.3], '#ffd9a0', facing(x, z));
    lamp([x, 4.6, z], '#ffd9a0', 1, 17);
  }

  playable(kit, [[-20, 20, 1], [20, 20, 1], [-20, -18, 3], [20, -18, 5]], -17);

  return finishTrainingMap(
    'Construction Site',
    'horde',
    kit,
    {
      sky: 'custom', skyTextureUrl: skyTexture('sunset'), particles: 'motes', skyColor: '#6b5242', fogColor: '#4a3d36', fogDensity: 0.008, horizonColor: '#9a7256', voidColor: '#17100d',
      ambientIntensity: 0.85, sunIntensity: 1.2, sunColor: '#ffd2a8',
    },
    HORDE_SETTINGS
  );
}

const BUILDERS: Record<string, () => MapDocument> = {
  prison: createHordePrisonMap,
  construction: createHordeConstructionMap,
};

export const createHordePlaceMap = (id: string): MapDocument => (BUILDERS[id] ?? BUILDERS[HORDE_PLACES[0]!.id]!)();
