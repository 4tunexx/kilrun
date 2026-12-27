/**
 * One training course per mode: a construction-yard setting in concrete, brick
 * and steel, with every mechanic of the mode laid out to try.
 */
import { COMPOUND_ROYALE_NAME, createCompoundRoyaleMap } from './compound-map';
import { createRankedCompetitiveMap, RANKED_COMPETITIVE_NAME } from './ranked-map';
import {
  defaultAnimation,
  type EditorEntity,
  type MapDocument,
} from '../map-document';
import { crane, loft, skyline, windowWall } from './training-architecture';
import { ACCENT, AMBER, DANGER, VIOLET, createKit, facing, finishTrainingMap, type PropName, gridTexture, skyTexture, turned, type Kit, type Tex, type Vec3 } from './training-kit';

export const TRAINING_DEATHRUN_NAME = 'Test Chamber — Deathrun';
export const TRAINING_HORDE_NAME = 'Containment Lab — Horde';
export const TRAINING_COMPETITIVE_NAME = 'Proving Arena — Competitive';
export const TRAINING_ROYALE_NAME = 'Test Grounds — Battle Royale';

const spin = (speed: number, size: Vec3, damage = 20): Partial<EditorEntity> => ({
  primitive: 'box',
  collisionSize: [1, 1, 1],
  color: '#8b929e',
  spinHazard: { enabled: true, speed, axis: 'y', shape: 'blade', size, damageOnTouch: true, damage, intervalMs: 450, instantKill: false },
});

export const jumpPad = (kit: Kit, x: number, z: number, boost: number, top = 0, yaw = 0) => {
  for (let i = 0; i < 2; i += 1) {
    const plate = kit.neon('Jump pad lift', [x, top + 0.25, z], [2.4, 0.03, 2.4], ACCENT, yaw);
    plate.opacity = 0.1;
    plate.ambient = { rise: 1.6, periodMs: 1900, phase: i / 2 };
  }
  return kit.box('Jump pad', [x, top, z], [3, 0.2, 3], 'dark', {
    rotation: [0, yaw, 0],
    kind: 'jump_pad',
    jumpPad: { enabled: true, boost },
    glow: { enabled: true, color: ACCENT, intensity: 0.7, bloom: 0.2, pulse: 'breathe', pulseSpeed: 0.5 },
  });
};

/** A teleporter pad that sends the player to a marker at `to`. */
const teleporter = (kit: Kit, name: string, from: Vec3, to: Vec3) => {
  const target = kit.neon(`${name} exit`, to, [2, 0.06, 2], ACCENT);
  kit.box(name, from, [2, 0.15, 2], 'dark', {
    teleport: { enabled: true, targetEntityId: target.id, cooldownMs: 1500 },
    glow: { enabled: true, color: ACCENT, intensity: 1, bloom: 0.4, pulse: 'breathe' },
  });
};

/** Glowing posts that mark a station from a distance. */
const gate = (kit: Kit, z: number, halfWidth: number, color: string, top = 0) => {
  for (const x of [-halfWidth, halfWidth]) kit.neon('Station post', [x, top, z], [0.18, 3.2, 0.18], color);
  kit.neon('Station beam', [0, top + 3.2, z], [halfWidth * 2 + 0.18, 0.14, 0.18], color);
};

// ─────────────────────────────────────────────────────────────────────────────
// Deathrun: one straight course, a station per mechanic, trapper walkway on the left.
export function createTrainingDeathrunMap(name = TRAINING_DEATHRUN_NAME): MapDocument {
  const kit = createKit();
  const { add, prop, box, floor, island, column, stairs, neon, lamp, reactive, perch } = kit;
  const spawn = (label: string, kind: EditorEntity['kind'], pos: Vec3, color: string) => add(label, kind, pos, { color });

  // Start hall
  island('Start floor', 0, 0, 12, 12, 'white');
  box('Start back wall', [0, 0, -6.25], [12, 4, 0.5], 'dark');
  for (let i = 0; i < 8; i += 1) spawn(`Runner spawn ${i + 1}`, 'start', [-4.9 + i * 1.4, 0, -2], '#22c55e');
  gate(kit, 5.8, 5.8, ACCENT);

  // 1 — jumping: three matching stones in line, gaps of 2 m, 3 m and 3.5 m.
  island('Stone 1', 0, 9.5, 4, 3, 'white');
  island('Stone 2', 0, 15.5, 4, 3, 'white');
  island('Stone 3', 0, 22, 4, 3, 'white');

  // 2 — stairs up to a deck, then a drop onto the spinner lane.
  island('Checkpoint 1 floor', 0, 30, 12, 8, 'white');
  add('Checkpoint 1', 'checkpoint', [0, 0, 28], { color: '#a3e635' });
  const deck = stairs('Deck stairs', 0, 34, '+z', 6, 6, 'grey');
  island('Deck', 0, 41, 8, 6.8, 'white', deck);
  island('Spinner lane', 0, 51, 12, 14, 'grey', 0, DANGER);
  add('Spinner low', 'spinner', [0, 0.5, 49], spin(1.1, [8, 0.5, 0.6]));
  add('Spinner high', 'spinner', [0, 0.5, 55], spin(-1.5, [8, 0.5, 0.6]));

  // 3 — jump pad across a gap onto a 4 m ledge.
  jumpPad(kit, 0, 56.3, 15.5);
  island('High ledge', 0, 64.5, 10, 7, 'white', 4);
  add('Checkpoint 2', 'checkpoint', [0, 4, 65], { color: '#a3e635' });
  island('Landing floor', 0, 73, 12, 6, 'white');

  // 4 — a moving platform over a long pit, between two pairs of pylons.
  floor('Moving platform', 0, 79, 5, 4, 'dark', 0, {
    motion: { enabled: true, offset: [0, 0, 8], periodMs: 5200, phaseMs: 0 },
  });
  for (const x of [-5.6, 5.6]) for (const z of [79, 87]) {
    box('Pit pylon', [x, -16, z], [0.9, 18, 0.9], 'dark', { rotation: [0, 45, 0], solid: false, collideMaterial: 'walkthrough' });
    neon('Pylon cap', [x, 2, z], [0.7, 0.12, 0.7], ACCENT);
  }

  // 5 — trap corridor, armed from the trapper walkway.
  island('Trap corridor', 0, 100, 12, 20, 'white', 0, DANGER);
  add('Checkpoint 3', 'checkpoint', [0, 0, 91.5], { color: '#a3e635' });
  const trap = (label: string, z: number, height: number, obstacleKind: 'spike' | 'crusher' | 'laser') => {
    neon(`${label} warning line`, [0, 0.01, z - 1.4], [12, 0.03, 0.25], DANGER);
    return box(label, [0, 0, z], [11, height, 1], 'hazard', {
      kind: 'trap',
      solid: false,
      opacity: 0.85,
      hazard: { enabled: true, damage: 30, intervalMs: 400, instantKill: false, mode: 'button', activeMs: 1600, obstacleKind },
    });
  };
  const spikes = trap('Spike strip', 97, 0.6, 'spike');
  const crusher = trap('Crusher', 102, 2.4, 'crusher');
  const laser = trap('Laser wall', 107, 2.2, 'laser');

  // 6 — surfaces: ice, conveyor, sand, water side by side.
  const lane = (label: string, x: number, tex: Tex, extra: Partial<EditorEntity>) =>
    floor(label, x, 117, 3, 14, tex, 0, extra);
  lane('Ice lane', -4.5, 'white', { surface: { ice: true }, collideMaterial: 'ice', color: '#d6f1fb', opacity: 0.85 });
  lane('Conveyor lane', -1.5, 'dark', { surface: { conveyor: true, conveyorSpeed: 4 } });
  lane('Sand lane', 1.5, 'grey', { collideMaterial: 'sand', color: '#cfc3ab' });
  lane('Water lane', 4.5, 'white', { collideMaterial: 'water', color: '#4aa9cc', opacity: 0.55 });
  for (let z = 111.5; z <= 122.5; z += 2.2) neon('Conveyor mark', [-1.5, 0, z], [2, 0.015, 0.12], ACCENT);
  for (const x of [-6, -3, 0, 3, 6]) neon('Lane divider', [x, -0.2, 117], [0.08, 0.1, 14], '#e2e8f0');
  for (const x of [-4.5, 4.5]) column('Lane support', x, 117, 1.6, 3, -0.5);

  // 7 — button door with a button on each side.
  island('Door floor', 0, 128, 12, 8, 'white');
  add('Checkpoint 4', 'checkpoint', [0, 0, 126], { color: '#a3e635' });
  for (const x of [-4, 4]) box('Door wall', [x, 0, 131], [4, 4, 0.6], 'dark');
  box('Door lintel', [0, 3.2, 131], [4, 0.8, 0.6], 'dark');
  neon('Door header', [0, 3.05, 130.65], [4, 0.1, 0.08], ACCENT);
  const door = box('Test door', [0, 0, 131], [4, 3.2, 0.4], 'grey', { kind: 'door' });
  for (const [label, x] of [['Door button', 3.4], ['Door button left', -3.4]] as const) {
    add(label, 'button', [x, 0, 128.5], {
      color: DANGER,
      animation: { ...defaultAnimation(), trigger: 'interact', radius: 2.5, cooldownMs: 1500, activatesEntityIds: [door.id] },
    });
  }

  // 8 — reaction materials in mirrored pairs: shoot or punch everything.
  island('Target range', 0, 139, 12, 14, 'grey');
  for (const x of [-4.5, 4.5]) {
    reactive('Breakable crate', 'breakable', [x, 0, 135], [1.2, 1.2, 1.2], 'grey', {}, facing(x, 135, 0, 132));
    reactive('Explosive barrel', 'explosive', [x, 0, 138.5], [1, 1.3, 1], 'hazard', {}, 45);
  }
  for (const x of [-2.6, 2.6]) reactive('Glass pane', 'glass', [x, 0, 141], [2, 2.2, 0.2], 'white', {}, facing(x, 141, 0, 133));
  reactive('Pushable block', 'pushable', [4.5, 0, 143.5], [1.4, 1.4, 1.4], 'white', {}, facing(4.5, 143.5, 0, 133));
  reactive('Jelly block', 'jelly', [-4.5, 0, 143.5], [1.4, 1.4, 1.4], 'white', {}, facing(-4.5, 143.5, 0, 133));

  // 9 — disappearing floor tiles over a pit, inside a row of pylons.
  [149, 153, 157].forEach((z, i) => {
    floor(`Vanishing tile ${i + 1}`, 0, z, 4, 3, 'hazard', 0, {
      solidFx: { enabled: true, mode: 'disappear', trigger: 'step', style: 'glitch', radius: 2, delayMs: 700, durationMs: 500, restoreMs: 3000, collideAt: 0.5 },
    });
    for (const x of [-5.6, 5.6]) {
      box('Pit pylon', [x, -16, z], [0.9, 18, 0.9], 'dark', { rotation: [0, 45, 0], solid: false, collideMaterial: 'walkthrough' });
      neon('Pylon cap', [x, 2, z], [0.7, 0.12, 0.7], DANGER);
    }
  });

  // 10 — teleport to the finish (either side), or walk the last gap.
  island('Teleport floor', 0, 164, 12, 8, 'white');
  teleporter(kit, 'Finish teleporter', [-4, 0, 165], [-4, 0, 173]);
  teleporter(kit, 'Finish teleporter right', [4, 0, 165], [4, 0, 173]);
  island('Finish floor', 0, 176, 14, 12, 'white');
  box('Finish back wall', [0, 0, 182.25], [14, 5, 0.5], 'dark');
  box('Finish pad', [0, 0, 180], [6, 0.12, 4], 'white', {
    kind: 'finish',
    glow: { enabled: true, color: ACCENT, intensity: 1, bloom: 0.4, pulse: 'breathe' },
  });
  gate(kit, 177, 4, ACCENT);
  for (const side of [-1, 1]) prop('container-long', [side * 5.8, 0, 179], 90);

  // The site around the course.
  for (let i = 0; i < 7; i += 1) {
    for (const side of [-1, 1]) {
      const x = side * (24 + ((i + (side + 1)) % 3) * 4);
      kit.box('Skyline block', [x, -16, 4 + i * 30], [9, 18 + ((i * 7) % 9), 11], i % 3 === 0 ? 'brick' : 'dark', { solid: false, collideMaterial: 'walkthrough' });
    }
  }
  crane(kit, -20, 45, 17, -30, 2);
  crane(kit, 20, 120, 19, 200, -1.5);

  // High lines: launch above the course and hop along the perches. A faster, riskier way through.
  jumpPad(kit, 4, 28.5, 20);
  [36, 42, 48.5, 55].forEach((z) => perch('Sky line perch', 4, z, 3, 3.5, 5.5, VIOLET));
  jumpPad(kit, 4.5, 108.8, 20);
  [116.5, 123].forEach((z) => perch('Surface line perch', 4.5, z, 3, 3.5, 5, VIOLET));

  // Lights chasing down both edges toward the finish.
  for (let i = 0; i < 24; i += 1) {
    for (const x of [-7, 7]) {
      const light = neon('Runway light', [x, 0.4, 4 + i * 7.4], [0.16, 0.16, 1.2], ACCENT);
      light.glow = { enabled: true, color: ACCENT, intensity: 0.7, bloom: 0.2, pulse: 'breathe', pulseSpeed: 0.35, pulsePhase: 1 - ((i % 6) / 6) };
    }
  }

  // Trapper walkway behind glass on the left, with its mirror image as a gallery on the right.
  floor('Trapper walkway', -11, 89, 4, 190, 'dark');
  floor('Viewing gallery', 11, 89, 4, 190, 'dark');
  for (const side of [-1, 1]) {
    box(side < 0 ? 'Trapper glass' : 'Gallery glass', [side * 7.6, 0, 89], [0.2, 3, 190], 'white', { color: '#8fd3ee', opacity: 0.14 });
    for (const edge of [8.97, 13.03]) neon('Walkway edge', [side * edge, -0.2, 89], [0.06, 0.1, 190], side < 0 ? DANGER : ACCENT);
    for (let z = 4; z <= 180; z += 16) column('Walkway support', side * 11, z, 1.2, 1.2, -0.5);
  }
  spawn('Trapper spawn', 'spawn_trapper', [-11, 0, 3], '#ef4444');
  const trapButton = (label: string, z: number, target: EditorEntity, cooldownMs: number) => {
    neon(`${label} marker`, [-12.6, 0, z], [0.3, 2, 0.3], DANGER);
    target.animation = { ...target.animation!, listenToEntityId: `trn_btn_${label}` };
    const button = add(label, 'button', [-11, 0, z], {
      color: DANGER,
      animation: { ...defaultAnimation(), trigger: 'interact', radius: 2.2, cooldownMs, activatesEntityIds: [target.id] },
    });
    button.id = `trn_btn_${label}`;
  };
  trapButton('Spike button', 97, spikes, 4000);
  trapButton('Crusher button', 102, crusher, 6000);
  trapButton('Laser button', 107, laser, 8000);

  // Station gates and lamps.
  gate(kit, 91, 5.8, ACCENT);
  gate(kit, 133, 5.8, ACCENT);
  for (const [z, color] of [[0, '#e6f0fa'], [30, '#e6f0fa'], [64, '#bcdcf5'], [100, '#e6f0fa'], [139, '#e6f0fa'], [178, '#bcdcf5']] as const) {
    lamp([0, z === 64 ? 10 : 6, z], color);
  }

  return finishTrainingMap(
    name,
    'deathrun',
    kit,
    {
      sky: 'custom', skyTextureUrl: skyTexture('moonlit'), particles: 'motes', skyColor: '#2a3560', fogColor: '#232d52', fogDensity: 0.005, horizonColor: '#3a4880', voidColor: '#121a33',
      ambientIntensity: 0.9, sunIntensity: 1.35, sunColor: '#dfe8ff',
    },
    { deathrun: { warmupSec: 10, roundTimeSec: 420, maxRunners: 8, trapperEnabled: true, livesPerRunner: 0, checkpointRespawn: true, allowFly: true } }
  );
}

/** A clump of cover: two crates, one stacked on top, a drum beside them. */
const stash = (kit: Kit, x: number, z: number, yaw: number) => {
  const at = (dx: number, dz: number, y = 0): Vec3 => {
    const [wx, wz] = turned(x, z, yaw, dx, dz);
    return [wx, y, wz];
  };
  kit.prop('crate', at(-0.65, 0), yaw, [1.3, 1.3, 1.3]);
  kit.prop('crate', at(0.65, 0), yaw, [1.3, 1.3, 1.3]);
  kit.prop('crate', at(-0.2, 0, 1.3), yaw + 20, [1, 1, 1]);
  kit.prop('drum', at(1.9, 0.3), 0);
};

/** Columns under an arena, so from its edge it stands over the void. */
const arenaColumns = (kit: Kit, halfX: number, halfZ: number) => {
  for (const x of [-halfX + 2, 0, halfX - 2]) for (const z of [-halfZ + 2, 0, halfZ - 2]) kit.column('Arena', x, z, 3, 3, -0.5);
  for (const x of [-halfX - 0.52, halfX + 0.52]) kit.neon('Under strip', [x, -0.3, 0], [0.06, 0.12, halfZ * 2 + 1], ACCENT);
  for (const z of [-halfZ - 0.52, halfZ + 0.52]) kit.neon('Under strip', [0, -0.3, z], [halfX * 2 + 1, 0.12, 0.06], ACCENT);
};

/** Perimeter walls around a rectangular arena. */
export const arenaWalls = (kit: Kit, halfX: number, halfZ: number, height: number) => {
  arenaColumns(kit, halfX, halfZ);
  for (const z of [-halfZ - 0.25, halfZ + 0.25]) {
    kit.box('Arena wall', [0, 0, z], [halfX * 2 + 1, height, 0.5], 'white');
    kit.box('Wall cap', [0, height, z], [halfX * 2 + 1.2, 0.2, 0.7], 'dark');
    for (let x = -halfX; x <= halfX; x += 8) kit.box('Pilaster', [x, 0, z - Math.sign(z) * 0.4], [0.8, height + 0.4, 0.5], 'dark');
  }
  for (const x of [-halfX - 0.25, halfX + 0.25]) {
    kit.box('Arena wall', [x, 0, 0], [0.5, height, halfZ * 2], 'white');
    kit.box('Wall cap', [x, height, 0], [0.7, 0.2, halfZ * 2], 'dark');
    for (let z = -halfZ + 4; z <= halfZ - 4; z += 8) kit.box('Pilaster', [x - Math.sign(x) * 0.4, 0, z], [0.5, height + 0.4, 0.8], 'dark');
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// Horde: a 40 m lab. Survivors hold the middle; monsters come from four bays.
export function createTrainingHordeMap(name = TRAINING_HORDE_NAME): MapDocument {
  const kit = createKit();
  const { add, prop, box, floor, stairs, neon, lamp, reactive, perch } = kit;

  floor('Lab floor', 0, 0, 40, 40, 'grey');
  arenaWalls(kit, 20, 20, 4.5);

  // Central deck (1.4 m) with stairs north and south.
  const h = 1.4;
  box('Central deck', [0, 0, 0], [10, h, 8], 'white');
  stairs('South stairs', 0, -6.4, '+z', 4, 4, 'grey');
  stairs('North stairs', 0, 6.4, '-z', 4, 4, 'grey');
  for (const x of [-4.6, 4.6]) for (const z of [-3.6, 3.6]) neon('Deck post', [x, h, z], [0.18, 1.2, 0.18], ACCENT);

  [-3, -1, 1, 3].forEach((x, i) => add(`Survivor spawn ${i + 1}`, 'start', [x, 0, -10], { color: '#22c55e' }));

  // Side sniper ledges reached by jump pads.
  for (const sx of [-1, 1]) {
    floor('Sniper ledge', sx * 18, 0, 4, 12, 'white', 3);
    jumpPad(kit, sx * 13.5, 0, 14);
  }

  // Cover, mirrored into all four quarters.
  for (const x of [-9, 9]) for (const z of [-9, 9]) box('Pillar', [x, 0, z], [1.6, 3.4, 1.6], 'dark', { rotation: [0, 45, 0] });
  for (const x of [-9, 9]) for (const z of [-9, 9]) neon('Pillar cap', [x, 3.4, z], [1.7, 0.12, 1.7], ACCENT, 45);
  for (const x of [-5, 5]) for (const z of [-12, 12]) prop('barrier-concrete', [x, 0, z], facing(x, z), [3, 1.1, 1]);

  // Supplies stacked along the walls, the same in every quarter.
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      prop('pallet', [x * 11, 0, z * 18.4], 90);
      prop('crate', [x * 11, 0.28, z * 18.4]);
      prop('drum', [x * 18.6, 0, z * 8.2]);
      prop('drum', [x * 18.6, 0, z * 9.6]);
    }
    prop('weapon-crate-long', [x * 3.6, h, 0], 90);
  }

  // Monster bays in the corners, opening at waves 1, 1, 3 and 5.
  const bays: [number, number, number][] = [[-16, 16, 1], [16, 16, 1], [-16, -16, 3], [16, -16, 5]];
  bays.forEach(([x, z, waveMin], i) => {
    const light = neon(`Bay ${i + 1} floor light`, [x, 0.01, z], [4.5, 0.03, 4.5], DANGER, 45);
    light.glow = { enabled: true, color: DANGER, intensity: 0.6, bloom: 0.2, pulse: 'breathe', pulseSpeed: 0.3, pulsePhase: i / 4 };
    for (const dx of [-2.4, 2.4]) neon('Bay post', [x + dx, 0, z], [0.2, 3, 0.2], DANGER);
    add(`Monster spawn ${i + 1}`, 'spawn_monster', [x, 0, z], {
      color: DANGER,
      monsterSpawn: { monsterType: 'mixed', size: 0, level: 1, hp: 0, damage: 0, speed: 0, radius: 0, waveMin, waveMax: 0, countPerWave: 2 + i, spawnIntervalSec: 1.5 },
    });
  });

  // Support stations.
  box('Health floor', [0, 0, 15], [5, 0.08, 4], 'white', { kind: 'health_floor', healthFloor: { healPerTick: 8, intervalMs: 500, maxHealPercent: 100 } });
  box('Revive pad', [0, 0, -16], [4, 0.1, 4], 'white', { kind: 'revive_pad', revive: { reviveTimeMs: 4000, capacity: 1 } });
  const zone = (label: string, pos: Vec3, effect: 'energy' | 'speed' | 'shield', amount: number, color: string) => {
    neon(`${label} ring`, [pos[0], 0.01, pos[2]], [3, 0.03, 3], color);
    add(label, 'trigger_zone', pos, {
      color,
      triggerZone: { effect, amount, intervalMs: 500, durationMs: 5000, text: '', team: 'any', width: 3, depth: 3, height: 3 },
    });
  };
  // One station in each quarter.
  zone('Energy zone', [-13, 0, 6], 'energy', 10, ACCENT);
  zone('Speed zone', [-13, 0, -6], 'speed', 1.4, ACCENT);
  zone('Shield zone', [13, 0, 6], 'shield', 5, ACCENT);
  box('Red zone', [13, 0, -6], [3, 0.06, 3], 'hazard', { kind: 'red_zone', solid: false, redZone: { damagePerTick: 10, intervalMs: 600, instantKill: false } });
  add('Wave anchor', 'wave_anchor', [0, h, 0], { waveAnchor: { waveNumber: 1, difficultyMultiplier: 1 } });

  for (const x of [-1, 1]) for (const z of [-1, 1]) stash(kit, x * 6.5, z * 18.2, z > 0 ? 180 : 0);

  // Upper floor: a pad on each sniper ledge throws you up to the side perches, a jump from the middle deck.
  for (const sx of [-1, 1]) {
    jumpPad(kit, sx * 17.6, 4.4, 15, 3);
    perch('Upper side perch', sx * 10, 0, 5, 10, 7, ACCENT);
  }
  perch('Upper bridge', 0, 0, 8, 2.4, 7, ACCENT);

  skyline(kit, 20, 20, 13);
  crane(kit, -27, 24, 16, -40, 2);

  // Things to blow up.
  for (const x of [-1, 1]) {
    for (const z of [-15, 15]) reactive('Explosive barrel', 'explosive', [x * 7, 0, z], [1, 1.3, 1], 'hazard', {}, 45);
    for (const z of [-9, 9]) reactive('Supply crate', 'breakable', [x * 16, 0, z], [1.1, 1.1, 1.1], 'grey', {}, facing(x * 16, z));
  }

  lamp([0, 8, 0], '#e0f2fe', 2.2, 28);
  for (const [x, z] of [[-16, 16], [16, 16], [-16, -16], [16, -16]] as const) lamp([x, 4, z], '#f87171', 0.8, 10);
  lamp([0, 4, 15], '#e6f0fa', 1, 10);

  return finishTrainingMap(
    name,
    'horde',
    kit,
    {
      sky: 'custom', skyTextureUrl: skyTexture('blood-moon'), particles: 'embers', skyColor: '#4a2430', fogColor: '#2b2326', fogDensity: 0.01, horizonColor: '#5a2a36', voidColor: '#1c0f16',
      ambientIntensity: 0.85, sunIntensity: 1.15, sunColor: '#ffd9d0',
    },
    { horde: { warmupSec: 8, waveTimeSec: 90, intermissionSec: 15, maxPlayers: 4, startingWave: 1, totalWaves: 250, waveBuyTimeSec: 10, respawnOnWaveClear: true, difficultyScale: 1, bossEvery: 5 } }
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Competitive: 36 × 52 m, mirrored north/south so neither side is favoured.
export function createTrainingCompetitiveMap(name = TRAINING_COMPETITIVE_NAME): MapDocument {
  const kit = createKit();
  const { add, prop, box, floor, stairs, neon, lamp, reactive, perch } = kit;

  floor('Arena floor', 0, 0, 36, 52, 'grey');
  arenaWalls(kit, 18, 26, 4.5);

  for (const side of [-1, 1]) {
    const team = side < 0 ? 'team_a' : 'team_b';
    const color = side < 0 ? ACCENT : AMBER;
    const z = (d: number) => side * d;

    neon('Base line', [0, 0.01, z(20)], [36, 0.03, 0.3], color);
    [-4.5, -1.5, 1.5, 4.5].forEach((x, i) =>
      add(`${side < 0 ? 'Team A' : 'Team B'} spawn ${i + 1}`, `spawn_${team}` as const, [x, 0, z(23.5)], {
        color,
        rotation: [0, side < 0 ? 0 : 180, 0],
      })
    );
    // Screen wall so spawns cannot be shot from across the map.
    box('Spawn screen', [0, 0, z(19)], [8, 2.6, 0.6], 'brick');
    neon('Screen strip', [0, 2.6, z(19)], [8, 0.1, 0.62], color);
    add('Flag', 'ctf_flag', [0, 0, z(21)], { color, ctfFlag: { team } });
    add('Base heal', 'trigger_zone', [11, 0, z(23)], {
      color: ACCENT,
      triggerZone: { effect: 'heal', amount: 5, intervalMs: 500, durationMs: 4000, text: '', team, width: 4, depth: 4, height: 3 },
    });
    neon('Heal ring', [11, 0.01, z(23)], [4, 0.03, 4], color);

    // Cover, the same on the left, the right and in both halves.
    box('Tall cover', [0, 0, z(12)], [3, 2.6, 1], 'white');
    for (const x of [-1, 1]) {
      // Every piece turns its face to the hill, so the angles read as rings around the middle.
      prop('crate', [x * 16.8, 0, z(24.6)], 0, [1.4, 1.4, 1.4]);
      prop('drum', [x * 15.4, 0, z(25.2)]);
      prop('weapon-crate-long', [x * 6.4, 0, z(24.8)]);
      prop('barrier-concrete', [x * 6, 0, z(9)], facing(x * 6, z(9)), [4, 1.1, 1]);
      prop('container-small', [x * 13, 0, z(8)], facing(x * 13, z(8)), [3, 1.8, 1.4]);
      reactive('Breakable crate', 'breakable', [x * 8.5, 0, z(14)], [1.2, 1.2, 1.2], 'grey', {}, facing(x * 8.5, z(14)));
      reactive('Explosive barrel', 'explosive', [x * 9.5, 0, z(4)], [1, 1.3, 1], 'hazard', {}, facing(x * 9.5, z(4)));
      reactive('Window', 'glass', [x * 4, 0, z(5)], [2.4, 2.2, 0.2], 'white', {}, facing(x * 4, z(5)));
      // Sniper ledge in each corner, up a jump pad.
      floor('Sniper ledge', x * 15.5, z(15), 5, 6, 'grey', 3);
      neon('Ledge edge', [x * 12.97, 2.8, z(15)], [0.06, 0.1, 6], color);
      jumpPad(kit, x * 10.5, z(15), 14);
      // From the ledge a second pad goes up to the sky deck over the middle.
      jumpPad(kit, x * 15.5, z(17), 16, 3);
      perch('Sky perch', x * 11, z(11), 5, 5, 7, color);
    }
    lamp([0, 6, z(20)], color, 1.6, 20);
  }

  // Mid: a raised catwalk across the arena with the hill underneath.
  const deck = stairs('West stairs', -11.8, 0, '+x', 3, 8, 'white');
  stairs('East stairs', 11.8, 0, '-x', 3, 8, 'white');
  floor('Catwalk', 0, 0, 14, 3, 'dark', deck);
  for (const z of [-1.53, 1.53]) neon('Catwalk edge', [0, deck - 0.2, z], [14, 0.1, 0.06], ACCENT);
  for (const x of [-6.6, 6.6]) box('Catwalk support', [x, 0, 0], [0.8, deck - 0.5, 0.8], 'dark');
  add('Hill', 'control_point', [0, 0, 0], { color: ACCENT, controlPoint: { radius: 3.5, captureSec: 8, pointsPerSec: 1 } });
  neon('Hill ring', [0, 0.01, 0], [6, 0.03, 6], ACCENT, 45);

  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      windowWall(kit, x * 10.6, z * 5.6, 4.4, 'z', 'brick');
      stash(kit, x * 16.4, z * 9.5, x > 0 ? 90 : -90);
    }
  }
  // A narrow bridge over each half joins that team's two perches and leaves the hill open to the sky.
  for (const side of [-1, 1]) perch('Sky bridge', 0, side * 11, 17, 2, 7, side < 0 ? ACCENT : AMBER);

  skyline(kit, 18, 26, 13);
  crane(kit, -27, -18, 17, 20, 2);
  crane(kit, 27, 18, 17, 200, 2);

  // Water to wade through down both side lanes.
  for (const x of [-15.8, 15.8]) floor('Water channel', x, 0, 3, 8, 'white', 0.04, { collideMaterial: 'water', color: '#4aa9cc', opacity: 0.5 });
  lamp([0, 8, 0], '#e6f0fa', 2, 26);

  return finishTrainingMap(
    name,
    'competitive',
    kit,
    {
      sky: 'custom', skyTextureUrl: skyTexture('clear-day'), particles: 'motes', skyColor: '#6d8597', fogColor: '#77858f', fogDensity: 0.004, horizonColor: '#99a8b0', voidColor: '#0e1626',
      ambientIntensity: 1, sunIntensity: 1.7, sunColor: '#fff4e4',
    },
    { competitive: { maxPlayersPerTeam: 4, hillScoreLimit: 100, flagCaptureLimit: 3, roundCount: 5, roundTimeSec: 180, buyTimeSec: 15, warmupSec: 10 } }
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Battle Royale (2v2v2): 100 × 100 m, three bases around a central tower.
export function createTrainingRoyaleMap(name = TRAINING_ROYALE_NAME): MapDocument {
  const kit = createKit();
  const { add, prop, box, floor, stairs, neon, lamp, reactive, perch } = kit;

  floor('Ground', 0, 0, 100, 100, 'grey');
  arenaWalls(kit, 50, 50, 5);

  const bases = [
    { kind: 'spawn_team_a', label: 'Team A', x: 0, z: -40, color: ACCENT },
    { kind: 'spawn_team_b', label: 'Team B', x: 36, z: 36, color: AMBER },
    { kind: 'spawn_team_c', label: 'Team C', x: -36, z: 36, color: VIOLET },
  ] as const;
  for (const base of bases) {
    neon(`${base.label} pad`, [base.x, 0.01, base.z], [8, 0.03, 5], base.color);
    for (const [i, dx] of [-1.5, 1.5].entries()) add(`${base.label} spawn ${i + 1}`, base.kind, [base.x + dx, 0, base.z], { color: base.color });
    for (const dx of [-5, 5]) {
      box(`${base.label} wall`, [base.x + dx, 0, base.z], [0.6, 2.4, 6], 'dark');
      neon(`${base.label} banner`, [base.x + dx, 2.4, base.z], [0.2, 4, 0.2], base.color);
    }
    lamp([base.x, 6, base.z], base.color, 1.8, 18);
  }

  // Central tower: deck at 2.8 m with stairs on all four sides.
  const top = 2.8;
  box('Tower base', [0, 0, 0], [10, top, 10], 'white');
  stairs('Tower south', 0, -9.8, '+z', 3, 8, 'grey');
  stairs('Tower north', 0, 9.8, '-z', 3, 8, 'grey');
  stairs('Tower west', -9.8, 0, '+x', 3, 8, 'grey');
  stairs('Tower east', 9.8, 0, '-x', 3, 8, 'grey');
  box('Tower cover', [0, top, 0], [2.4, 1.3, 2.4], 'dark', { rotation: [0, 45, 0] });
  neon('Beacon', [0, top + 1.3, 0], [0.5, 12, 0.5], ACCENT, 45);
  lamp([0, 12, 0], '#e6f0fa', 2.2, 34);

  // Four matching houses, each squared up to the tower: a doorway faces it, with a jump pad to the roof.
  const house = (cx: number, cz: number) => {
    const yaw = facing(cx, cz);
    const at = (x: number, y: number, z: number): Vec3 => {
      const [wx, wz] = turned(cx, cz, yaw, x, z);
      return [wx, y, wz];
    };
    const spun: { rotation: Vec3 } = { rotation: [0, yaw, 0] };
    for (const z of [-4, 4]) for (const x of [-2.75, 2.75]) box('House wall', at(x, 0, z), [2.5, 3, 0.4], 'brick', spun);
    for (const x of [-3.8, 3.8]) box('House side', at(x, 0, 0), [0.4, 3, 7.6], 'white', spun);
    box('House roof', at(0, 3, 0), [8, 0.5, 8.4], 'dark', spun);
    for (const z of [-4.23, 4.23]) neon('Roof edge', at(0, 3.25, z), [8, 0.12, 0.06], ACCENT, yaw);
    const [px, pz] = turned(cx, cz, yaw, 0, -8);
    jumpPad(kit, px, pz, 14, 0, yaw);
    const [rx, rz] = turned(cx, cz, yaw, 0, 2.6);
    jumpPad(kit, rx, rz, 19, 3.5, yaw);
    lamp([cx, 2.6, cz], '#e6f0fa', 1, 9);
    reactive('Loot crate', 'breakable', at(-2.6, 0, 0), [1, 1, 1], 'grey', {}, yaw);
  };
  for (const x of [-22, 22]) for (const z of [-20, 20]) house(x, z);

  for (const x of [-1, 1]) {
    loft(kit, x * 22, 34, x > 0 ? '+x' : '-x');
    loft(kit, x * 42, -20, x > 0 ? '+x' : '-x', 6, 6);
    loft(kit, x * 27, -42, x > 0 ? '+x' : '-x');
    for (const z of [-1, 1]) {
      // Broken walls round the tower, so nothing sees clean across the middle.
      windowWall(kit, x * 14, z * 9, 6, 'z', 'brick');
      windowWall(kit, x * 29, z * 30, 7, 'x', 'white');
      stash(kit, x * 9, z * 14.5, facing(x * 9, z * 14.5));
      stash(kit, x * 31, z * 12, facing(x * 31, z * 12));
    }
    stash(kit, x * 6, 34, 0);
    stash(kit, x * 46, 8, 90);
    stash(kit, x * 22, -28, facing(x * 22, -28));
  }

  // Sky route: from any roof to an island, a hop to a stone, a hop to the crown round the beacon.
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      perch('Sky island', x * 17, z * 16, 7, 7, 9, ACCENT);
      perch('Sky stone', x * 9.5, z * 9, 4, 4, 9, ACCENT);
    }
  }
  perch('Sky crown', 0, 0, 11, 11, 9, ACCENT);

  // Ground launchers to four lookout perches.
  for (const side of [-1, 1]) {
    jumpPad(kit, side * 30, 9, 20);
    perch('West-east lookout', side * 30, 0, 6, 6, 6, ACCENT);
    jumpPad(kit, 0, side * 18, 20);
    perch('North-south lookout', 0, side * 27, 6, 6, 6, ACCENT);
  }

  skyline(kit, 50, 50, 16);
  crane(kit, -62, -34, 24, -20, 1.5);
  crane(kit, 62, 30, 24, 160, 1.5);
  crane(kit, 20, 63, 22, 60, -2);

  /** Cover that turns its face to the tower. */
  const cover = (x: number, z: number, piece: PropName, size: Vec3) => prop(piece, [x, 0, z], facing(x, z), size);
  // Sandbags run along their own z, so they turn a quarter further to face the tower.
  const sandbags = (x: number, z: number) => prop('sandbags', [x, 0, z], facing(x, z) + 90, [1.1, 1.1, 5]);
  for (const side of [-1, 1]) {
    const x = (d: number) => side * d;
    // Terrain patches: each has a twin across the middle.
    floor('Pond', x(36), 2, 10, 10, 'white', 0.04, { collideMaterial: 'water', color: '#4aa9cc', opacity: 0.5 });
    if (side < 0) floor('Ice patch', x(14), -34, 10, 8, 'white', 0.04, { collideMaterial: 'ice', surface: { ice: true }, color: '#d6f1fb', opacity: 0.8 });
    else floor('Sand patch', x(14), -34, 10, 8, 'grey', 0.04, { collideMaterial: 'sand', color: '#cfc3ab' });
    floor('Conveyor road', x(10), 26, 4, 8, 'dark', 0.04, { surface: { conveyor: true, conveyorSpeed: 4 } });
    for (let z = 23; z <= 29; z += 2) neon('Conveyor mark', [x(10), 0.05, z], [3, 0.015, 0.12], ACCENT);
    teleporter(kit, side < 0 ? 'West teleporter' : 'East teleporter', [x(45), 0, -45], [x(-42), 0, -40]);

    cover(x(10), -22, 'barrier-concrete', [4, 1.1, 1]);
    cover(x(10), 22, 'barrier-concrete', [4, 1.1, 1]);
    cover(x(16), 0, 'container-long', [4, 2, 1.9]);
    cover(x(36), -28, 'container-big', [4.9, 2.4, 2.35]);
    sandbags(x(40), 16);
    sandbags(x(40), -10);
    cover(x(14), 42, 'container-long', [4, 1.8, 1.9]);
    // Container yards against the side walls.
    prop('container-big', [x(46.5), 0, 30], 90);
    prop('container-long', [x(46.5), 4.26, 30], 90);
    prop('container-small', [x(46.5), 0, 37], 90);
    prop('tyre', [x(46.8), 0, 23], 0, [1.6, 0.5, 1.6]);
    for (const z of [-8, 10, 40]) reactive('Explosive barrel', 'explosive', [x(8), 0, z], [1, 1.3, 1], 'hazard', {}, facing(x(8), z));
    for (const z of [-25, 25]) lamp([x(25), 8, z], '#e6f0fa', 1.2, 24);
  }
  prop('water-tower', [0, 0, 45], 0, [6.4, 13.7, 6.4], { solid: false, collideMaterial: 'walkthrough' });
  box('Spike field', [-34, 0, -14], [6, 0.5, 6], 'hazard', {
    rotation: [0, facing(-34, -14), 0],
    kind: 'hazard',
    solid: false,
    hazard: { enabled: true, damage: 15, intervalMs: 600, instantKill: false, mode: 'timed', activeMs: 1500, obstacleKind: 'spike' },
  });
  add('Spinner', 'spinner', [34, 0.5, -14], spin(1.2, [9, 0.5, 0.6]));

  return finishTrainingMap(
    name,
    'battleroyale',
    kit,
    {
      sky: 'custom', skyTextureUrl: skyTexture('sunset'), particles: 'dust', skyColor: '#8a746c', fogColor: '#6a6264', fogDensity: 0.004, horizonColor: '#a89086', voidColor: '#170f18',
      ambientIntensity: 0.95, sunIntensity: 1.7, sunColor: '#ffd9b8',
    },
    {}
  );
}

/** Every training course, for menus and tests. */
export const TRAINING_MAPS = [
  { command: 'tpl-train-deathrun', label: TRAINING_DEATHRUN_NAME, create: createTrainingDeathrunMap },
  { command: 'tpl-train-horde', label: TRAINING_HORDE_NAME, create: createTrainingHordeMap },
  { command: 'tpl-train-competitive', label: TRAINING_COMPETITIVE_NAME, create: createTrainingCompetitiveMap },
  { command: 'tpl-ranked-competitive', label: RANKED_COMPETITIVE_NAME, create: createRankedCompetitiveMap },
  { command: 'tpl-train-battleroyale', label: TRAINING_ROYALE_NAME, create: createTrainingRoyaleMap },
  { command: 'tpl-compound-royale', label: COMPOUND_ROYALE_NAME, create: createCompoundRoyaleMap },
] as const;

export { gridTexture };
