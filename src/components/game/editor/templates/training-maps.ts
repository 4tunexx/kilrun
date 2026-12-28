/**
 * One training course per mode, in the Programme's own dark stone, with every
 * mechanic of the mode laid out to try.
 */
import { COMPOUND_ROYALE_NAME, createCompoundRoyaleMap } from './compound-map';
import { createTrainingCompetitiveMap, TRAINING_COMPETITIVE_NAME } from './arena-map';
import { createTrainingRoyaleMap, TRAINING_ROYALE_NAME } from './last-table-map';
import { jumpPad } from './jump-pad';
import { trialKit } from './trial-kit';
import { ENERGY, LINE, STONE } from './trial-style';
import { createRankedCompetitiveMap, RANKED_COMPETITIVE_NAME } from './ranked-map';
import {
  defaultAnimation,
  type EditorEntity,
  type MapDocument,
} from '../map-document';
import { darkness, solid as block, wall as wallWith, type Gap } from './training-architecture';
import { ACCENT, DANGER, VIOLET, createKit, facing, finishTrainingMap, gridTexture, skyTexture, type Kit, type Tex, type Vec3 } from './training-kit';

export const TRAINING_DEATHRUN_NAME = 'Test Chamber — Deathrun';
export const TRAINING_HORDE_NAME = 'Containment Lab — Horde';

const spin = (speed: number, size: Vec3, damage = 20): Partial<EditorEntity> => ({
  spinHazard: { enabled: true, speed, axis: 'y', shape: 'blade', size, damageOnTouch: true, damage, intervalMs: 450, instantKill: false },
});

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

  // The running line, and walls of light beside the two long pits.
  const { line, panel, saw } = trialKit(kit);
  for (const [z0, z1, y] of [[-3, 5.4, 0], [8.4, 10.6, 0], [14.4, 16.6, 0], [20.9, 23.1, 0], [26.6, 33.4, 0], [61.6, 67.4, 4], [70.6, 75.4, 0], [90.6, 109.4, 0], [124.6, 130, 0], [132.6, 145.4, 0], [160.6, 167.4, 0], [170.6, 177, 0]] as const) line([[0, y, z0], [0, y, z1]]);
  for (const s of [-1, 1]) {
    panel('Run wall', s * 4.4, 83, 0, 13, 4.2, -1.6, ENERGY);
    panel('Run wall', s * 4.4, 153, 0, 12, 4.2, -1.6, LINE);
  }
  saw('Slot saw', -3.2, 73, 0, 2.6, 0);
  saw('Slot saw', 3.2, 73, 0, 2.6, 0, -1.2);
  darkness(kit, 14, 96, 6, 88);

  // High lines: launch above the course and hop along the perches. A faster, riskier way through.
  // Each one hangs off a mast that rises out of the drop beside the course.
  const highPerch = (label: string, x: number, z: number, top: number) => {
    perch(label, x, z, 3, 3.5, top, VIOLET);
    kit.box(`${label} mast`, [7.4, -16, z], [0.5, 16 + top + 1, 0.5], 'dark', { solid: false, collideMaterial: 'walkthrough' });
    kit.box(`${label} arm`, [(x + 7.4) / 2, top - 0.8, z], [7.4 - x, 0.3, 0.4], 'dark', { solid: false, collideMaterial: 'walkthrough' });
  };
  jumpPad(kit, 4, 28.5, 20);
  [36, 42, 48.5, 55].forEach((z) => highPerch('Sky line perch', 4, z, 5.5));
  jumpPad(kit, 4.5, 108.8, 20);
  [116.5, 123].forEach((z) => highPerch('Surface line perch', 4.5, z, 5));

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
      sky: 'custom', skyTextureUrl: skyTexture('void-blue'), particles: 'motes', skyColor: '#2a3560', fogColor: '#232d52', fogDensity: 0.005, horizonColor: '#3a4880', voidColor: '#121a33',
      ambientIntensity: 0.9, sunIntensity: 1.35, sunColor: '#dfe8ff',
    },
    { deathrun: { warmupSec: 10, roundTimeSec: 420, maxRunners: 8, trapperEnabled: true, livesPerRunner: 0, checkpointRespawn: true, allowFly: true } }
  );
}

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
    kit.neon('Wall light', [0, height - 0.5, z - Math.sign(z) * 0.27], [halfX * 2, 0.08, 0.05], LINE);
    for (let x = -halfX; x <= halfX; x += 8) kit.box('Pilaster', [x, 0, z - Math.sign(z) * 0.4], [0.8, height + 0.4, 0.5], 'dark');
  }
  for (const x of [-halfX - 0.25, halfX + 0.25]) {
    kit.box('Arena wall', [x, 0, 0], [0.5, height, halfZ * 2], 'white');
    kit.box('Wall cap', [x, height, 0], [0.7, 0.2, halfZ * 2], 'dark');
    kit.neon('Wall light', [x - Math.sign(x) * 0.27, height - 0.5, 0], [0.05, 0.08, halfZ * 2], LINE);
    for (let z = -halfZ + 4; z <= halfZ - 4; z += 8) kit.box('Pilaster', [x - Math.sign(x) * 0.4, 0, z], [0.5, height + 0.4, 0.8], 'dark');
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// Horde: a 40 m lab. The control room stands in the middle, a cell in every corner,
// and the four wings between the cells are med bay, entry hall, power and storage.
export function createTrainingHordeMap(name = TRAINING_HORDE_NAME): MapDocument {
  const kit = createKit();
  const { add, prop, box, floor, stairs, neon, lamp, reactive, area } = kit;
  const solid = (label: string, pos: Vec3, size: Vec3, color: string) => block(kit, label, pos, size, color);
  const wall = (label: string, axis: 'x' | 'z', x: number, z: number, length: number, height: number, gaps: Gap[]) => wallWith(kit, label, axis, x, z, length, height, STONE.block, gaps);

  floor('Lab floor', 0, 0, 40, 40, 'grey');
  arenaWalls(kit, 20, 20, 4.5);

  // Control room (1.4 m): stairs north and south, consoles to fight from behind.
  const h = 1.4;
  box('Control deck', [0, 0, 0], [10, h, 8], 'white');
  stairs('South stairs', 0, -6.4, '+z', 4, 4, 'grey');
  stairs('North stairs', 0, 6.4, '-z', 4, 4, 'grey');
  for (const x of [-4.4, 4.4]) {
    solid('Console', [x, h, 0], [0.8, 1.1, 5], STONE.deep);
    neon('Console screen', [x, h + 1.1, 0], [0.5, 0.06, 4.4], ACCENT);
  }
  area('Control Room', 0, 0, 10, 13);

  // Four containment cells: solid corner rooms with a door in each inner wall.
  const cells: [number, number, number][] = [[-1, 1, 1], [1, 1, 1], [-1, -1, 3], [1, -1, 5]];
  cells.forEach(([sx, sz, waveMin], i) => {
    const x = sx * 16;
    const z = sz * 16;
    wall('Cell wall', 'x', x, sz * 12, 8, 3.2, [{ at: 0, width: 3.4 }]);
    wall('Cell wall', 'z', sx * 12, sz * 16.1, 7.8, 3.2, [{ at: 0, width: 3.4 }]);
    neon('Cell light', [x, 3.2, sz * 12], [8, 0.12, 0.4], DANGER);
    neon('Cell light', [sx * 12, 3.2, sz * 16.1], [0.4, 0.12, 7.8], DANGER);
    neon('Cell floor', [x, 0.004, z], [7.4, 0.02, 7.4], '#4a2229').glow = undefined;
    const light = neon(`Cell ${i + 1} floor light`, [x, 0.01, z], [3.6, 0.03, 3.6], DANGER, 45);
    light.glow = { enabled: true, color: DANGER, intensity: 0.6, bloom: 0.2, pulse: 'breathe', pulseSpeed: 0.3, pulsePhase: i / 4 };
    add(`Monster spawn ${i + 1}`, 'spawn_monster', [x, 0, z], {
      color: DANGER,
      monsterSpawn: { monsterType: 'mixed', size: 0, level: 1, hp: 0, damage: 0, speed: 0, radius: 0, waveMin, waveMax: 0, countPerWave: 2 + i, spawnIntervalSec: 1.5 },
    });
    lamp([x, 3.6, z], '#f87171', 0.8, 10);
    area(`Cell ${i + 1}`, x, z, 8, 8);
  });

  // East and west: a gallery along the wall with stairs at both ends, machines below.
  for (const s of [-1, 1]) {
    floor('Gallery', s * 18, 0, 4, 9.6, 'white', 2.8);
    stairs('Gallery stairs', s * 18, -9.6, '+z', 2.4, 8, 'grey');
    stairs('Gallery stairs', s * 18, 9.6, '-z', 2.4, 8, 'grey');
    solid('Gallery rail', [s * 16.1, 2.8, 0], [0.2, 0.9, 6.4], STONE.deep);
    for (const z of [-4.5, 4.5]) solid('Gallery post', [s * 16.3, 0, z], [0.4, 2.3, 0.4], STONE.deep);
    lamp([s * 14, 4, 0], '#e0f2fe', 0.9, 14);
  }
  for (const z of [-2.6, 0, 2.6]) {
    solid('Generator', [-19, 0, z], [1.6, 1.8, 1.8], STONE.wall);
    neon('Generator light', [-18.17, 1.2, z], [0.04, 0.12, 1.2], ACCENT);
    solid('Storage shelf', [19.2, 0, z], [1.2, 2, 2], STONE.wall);
  }
  prop('pallet', [13.4, 0, 6.4]);
  prop('crate', [13.4, 0.28, 6.4]);
  for (const s of [-1, 1]) {
    prop('crate', [12.6, 0, s * 3.4], 0, [1.3, 1.3, 1.3]);
    solid('Battery rack', [-12.6, 0, s * 3.4], [1.3, 1.3, 1.6], STONE.deep);
  }
  area('Power Room', -15.5, 0, 9, 22);
  area('Storage', 15.5, 0, 9, 22);

  // North: med bay. South: the entry hall, where survivors start and come back.
  box('Health floor', [0, 0, 16.5], [6, 0.08, 4], 'white', { kind: 'health_floor', healthFloor: { healPerTick: 8, intervalMs: 500, maxHealPercent: 100 } });
  for (const s of [-1, 1]) {
    solid('Med screen', [s * 5, 0, 13], [3, 1.9, 0.25], STONE.path);
    solid('Med bed', [s * 8.6, 0, 18.6], [1.1, 0.7, 2.2], STONE.path);
    solid('Entry desk', [s * 5, 0, -12.6], [3.4, 1.1, 0.8], STONE.wall);
    prop('crate', [s * 9.4, 0, -19], 14, [0.95, 0.95, 0.95]);
    // Pillars halfway to each cell: cover from every side of the control room.
    for (const z of [-9.4, 9.4]) {
      solid('Pillar', [s * 8.6, 0, z], [1.2, 4.5, 1.2], STONE.deep);
      neon('Pillar band', [s * 8.6, 2.8, z], [1.26, 0.1, 1.26], ACCENT);
    }
    for (const z of [-17, 10.8]) reactive('Explosive barrel', 'explosive', [s * 10.9, 0, z], [1, 1.3, 1], 'hazard');
  }
  box('Revive pad', [0, 0, -18], [4, 0.1, 3], 'white', { kind: 'revive_pad', revive: { reviveTimeMs: 4000, capacity: 1 } });
  [-3, -1, 1, 3].forEach((x, i) => add(`Survivor spawn ${i + 1}`, 'start', [x, 0, -15], { color: '#22c55e' }));
  area('Med Bay', 0, 16, 22, 8);
  area('Entry Hall', 0, -16, 22, 8);

  const zone = (label: string, pos: Vec3, effect: 'energy' | 'speed' | 'shield', amount: number) => {
    neon(`${label} ring`, [pos[0], 0.01, pos[2]], [3, 0.03, 3], ACCENT);
    add(label, 'trigger_zone', pos, {
      color: ACCENT,
      triggerZone: { effect, amount, intervalMs: 500, durationMs: 5000, text: '', team: 'any', width: 3, depth: 3, height: 3 },
    });
  };
  zone('Energy zone', [-12.6, 0, 0], 'energy', 10);
  zone('Shield zone', [12.6, 0, 0], 'shield', 5);
  add('Wave anchor', 'wave_anchor', [0, h, 0], { waveAnchor: { waveNumber: 1, difficultyMultiplier: 1 } });

  darkness(kit, 20, 20);
  lamp([0, 8, 0], '#e0f2fe', 2.2, 28);
  lamp([0, 4, 16], '#e6f0fa', 1, 12);

  return finishTrainingMap(
    name,
    'horde',
    kit,
    {
      sky: 'custom', skyTextureUrl: skyTexture('void-red'), particles: 'embers', skyColor: '#4a2430', fogColor: '#2b2326', fogDensity: 0.01, horizonColor: '#5a2a36', voidColor: '#1c0f16',
      ambientIntensity: 0.85, sunIntensity: 1.15, sunColor: '#ffd9d0',
    },
    { horde: { warmupSec: 8, waveTimeSec: 90, intermissionSec: 15, maxPlayers: 4, startingWave: 1, totalWaves: 250, waveBuyTimeSec: 10, respawnOnWaveClear: true, difficultyScale: 1, bossEvery: 5 } }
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

export { jumpPad, createTrainingCompetitiveMap, createTrainingRoyaleMap, gridTexture };
