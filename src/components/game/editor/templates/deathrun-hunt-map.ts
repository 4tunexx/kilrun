/**
 * "Deathrun Hunt" — the one-map template for the Hunt round flow (see shared/deathrun-hunt.ts and
 * server/src/rooms/deathrun-hunt-controller.ts).
 *
 * Built only from existing entity kinds (start, finish, button, door, trap, spinner, jump_pad, light,
 * spawn_trapper, prop) — no new kinds. Everything is authored in editor space (x lateral, y up,
 * z along the course); the hunt anchors in `modeSettings.deathrun.hunt` are in sim space
 * (sim x = editor z, sim y = editor x, sim z = editor y).
 *
 * Layout (course runs along +z):
 *   Start (z -4..4) → course (z 4..100, 12 wide) → finish platform (z 100..114, 16 wide, big enough
 *   for 8 runners, holds the hunt button) → maze (z 116..161) with the real Finish at its far end.
 *   Trapper pod: x -13..-9, z 0..100, behind a glass wall, with the trap buttons, a forward
 *   (speed-up) and a backward (slow-down) escalator, and the trapper spawn.
 *   Glass ceilings float above the maze; dead and lazy players spawn up there.
 */
import {
  DEFAULT_ENVIRONMENT,
  DEFAULT_DEATHRUN_SETTINGS,
  defaultAnimation,
  type EditorEntity,
  type EditorLayer,
  type MapDocument,
} from '../map-document';

import { darkness } from './training-architecture';
import { createKit, skyTexture, type Kit } from './training-kit';
import { trialKit } from './trial-kit';
import { trialStyle } from './trial-style';

/** Tiny seeded PRNG so the maze is identical every time the template is built. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const HUNT_MAP_NAME = 'Deathrun Hunt';

/** Maze grid (cells are CELL units square). */
const MAZE_COLS = 7;
const MAZE_ROWS = 9;
const CELL = 5;
const MAZE_Z0 = 116;
const WALL_H = 3.4;
const WALL_T = 0.6;

export function createDeathrunHuntMap(name = HUNT_MAP_NAME): MapDocument {
  let n = 0;
  const id = (p: string) => `hunt_${p}_${(n += 1)}`;
  const layers: EditorLayer[] = [
    { id: 'hunt_floor', name: 'Course', visible: true, locked: false, order: 0 },
    { id: 'hunt_pod', name: 'Trapper Pod', visible: true, locked: false, order: 1 },
    { id: 'hunt_maze', name: 'Maze & Glass', visible: true, locked: false, order: 2 },
    { id: 'hunt_spawns', name: 'Spawns & Logic', visible: true, locked: false, order: 3 },
  ];
  const entities: EditorEntity[] = [];

  /** Solid box: position is the bottom-centre (every entity is bottom-aligned), size is [x, y, z] extents. */
  const box = (
    label: string,
    layerId: string,
    pos: [number, number, number],
    size: [number, number, number],
    color: string,
    extra: Partial<EditorEntity> = {}
  ): EditorEntity => {
    const e: EditorEntity = {
      id: id('box'),
      name: label,
      kind: 'prop',
      layerId,
      primitive: 'box',
      collisionSize: [1, 1, 1],
      position: pos,
      rotation: [0, 0, 0],
      scale: size,
      color,
      solid: true,
      animation: defaultAnimation(),
      ...extra,
    };
    entities.push(e);
    return e;
  };
  /** Floor slab whose TOP surface sits at y = top. */
  const floor = (
    label: string,
    layerId: string,
    cx: number,
    cz: number,
    w: number,
    d: number,
    color: string,
    top = 0,
    extra: Partial<EditorEntity> = {}
  ) => box(label, layerId, [cx, top - 1, cz], [w, 1, d], color, extra);
  const marker = (
    label: string,
    kind: EditorEntity['kind'],
    pos: [number, number, number],
    color: string,
    extra: Partial<EditorEntity> = {}
  ): EditorEntity => {
    const e: EditorEntity = {
      id: id(String(kind)),
      name: label,
      kind,
      layerId: 'hunt_spawns',
      position: pos,
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      color,
      animation: defaultAnimation(),
      ...extra,
    };
    entities.push(e);
    return e;
  };

  // ── Start area ──────────────────────────────────────────────────────────
  floor('Start Floor', 'hunt_floor', 0, 0, 18, 10, '#3d5a80');
  for (let i = 0; i < 8; i += 1) {
    marker(`Runner Spawn ${i + 1}`, 'start', [-5.6 + i * 1.6, 0, 0], '#22c55e');
  }

  // ── Course (z 4..100, 12 wide) ──────────────────────────────────────────
  // 1) Flat run with two spinners.
  floor('Course A', 'hunt_floor', 0, 12, 12, 16, '#4a6fa5'); // z 4..20
  for (const [sz, speed] of [[11, 1.1], [17, -1.4]] as const) {
    marker(`Spinner ${sz}`, 'spinner', [0, 0.6, sz], '#f97316', {
      primitive: 'box',
      collisionSize: [1, 1, 1],
      spinHazard: { enabled: true, speed, axis: 'y', shape: 'blade', size: [8, 0.5, 0.6], damageOnTouch: true, damage: 25, intervalMs: 450, instantKill: false },
    });
  }
  // 2) Gap hopping: stepping stones.
  [[-3, 23], [3, 27], [-2, 31]].forEach(([x, z], i) => floor(`Stone ${i + 1}`, 'hunt_floor', x, z, 4, 3, '#5b8fd1'));
  // 3) Jump pad onto a moving platform.
  floor('Course B', 'hunt_floor', 0, 38, 12, 6, '#4a6fa5'); // z 35..41
  marker('Jump Pad', 'jump_pad', [0, 0, 40], '#a3e635', {
    primitive: 'box',
    collisionSize: [1, 1, 1],
    scale: [3, 0.3, 3],
    jumpPad: { enabled: true, boost: 15 },
  });
  floor('Moving Platform', 'hunt_floor', 0, 47, 5, 4, '#fbbf24', 0, {
    motion: { enabled: true, offset: [4.5, 0, 0], periodMs: 4200, phaseMs: 0 },
  });
  // 4) Trap corridor — three button traps the trapper times against the runners.
  floor('Course C', 'hunt_floor', 0, 62, 12, 20, '#4a6fa5'); // z 52..72
  // 5) Spinner + beam, 6) spike field and a last leap.
  floor('Beam', 'hunt_floor', 0, 76, 3, 8, '#5b8fd1'); // z 72..80
  marker('Spinner Beam', 'spinner', [0, 0.6, 76], '#f97316', {
    primitive: 'box',
    collisionSize: [1, 1, 1],
    spinHazard: { enabled: true, speed: 1.6, axis: 'y', shape: 'blade', size: [6, 0.5, 0.6], damageOnTouch: true, damage: 30, intervalMs: 400, instantKill: false },
  });
  floor('Course D', 'hunt_floor', 0, 87, 12, 14, '#4a6fa5'); // z 80..94
  floor('Last Stone', 'hunt_floor', 0, 97, 4, 3, '#5b8fd1'); // z 95.5..98.5

  // Traps (button-armed). Cooldowns 3–10 s are set on the buttons below.
  const mkTrap = (label: string, pos: [number, number, number], size: [number, number, number], kind: 'spike' | 'saw' | 'crusher' | 'laser', activeMs: number) =>
    marker(label, 'trap', pos, '#ef4444', {
      primitive: 'box',
      collisionSize: [1, 1, 1],
      scale: size,
      hazard: { enabled: true, damage: 35, intervalMs: 400, instantKill: false, mode: 'button', activeMs, obstacleKind: kind },
    });
  const t1 = mkTrap('Spike Strip', [0, 0, 56], [10, 1.2, 1.6], 'spike', 1400);
  const t2 = mkTrap('Crusher', [0, 0, 63], [10, 2.8, 1.8], 'crusher', 1600);
  const t3 = mkTrap('Laser Wall', [0, 0, 70], [10, 2.4, 0.8], 'laser', 1800);
  const t4 = mkTrap('Rear Spikes', [0, 0, 90], [10, 1.2, 1.6], 'spike', 1500);
  const t5 = mkTrap('Stone Saw', [0, 0, 97], [3.6, 2, 2.4], 'saw', 1200);

  // ── Finish platform (z 100..114) + hunt button ──────────────────────────
  floor('Finish Platform', 'hunt_floor', 0, 107, 16, 14, '#fbbf24');
  const gate = marker('Pod Gate', 'door', [-8.2, 0, 100], '#38bdf8', {
    primitive: 'box',
    collisionSize: [1, 1, 1],
    scale: [0.4, 3, 4],
    opacity: 0.28,
    solid: true,
  });
  const huntButton = marker('HUNT BUTTON', 'button', [0, 0, 108], '#ef4444', {
    animation: { ...defaultAnimation(), radius: 3.2, cooldownMs: 800, activatesEntityIds: [gate.id], trigger: 'interact' },
  });

  // ── Trapper pod (x -13..-9, z 0..100) behind glass ──────────────────────
  floor('Pod Floor', 'hunt_pod', -11, 50, 4.6, 104, '#334155');
  box('Pod Back Wall', 'hunt_pod', [-13.5, 0, 50], [0.5, 5, 104], '#1e293b');
  box('Pod Roof', 'hunt_pod', [-11, 5, 50], [4.6, 0.4, 104], '#1e293b', { opacity: 0.35 });
  // Glass wall between the pod and the course (low opacity, solid so runners cannot reach in).
  box('Pod Glass', 'hunt_pod', [-7.1, 0, 50], [0.3, 4.4, 104], '#7dd3fc', { opacity: 0.22 });
  marker('Trapper Spawn', 'spawn_trapper', [-11, 0, 3], '#ef4444');
  // Escalators (conveyor pads): forward = speeds the trapper up, backward = slows them.
  const escalator = (label: string, x: number, speed: number, yaw: number, color: string) =>
    floor(label, 'hunt_pod', x, 50, 1.9, 92, color, 0.05, {
      surface: { conveyor: true, conveyorSpeed: speed },
      rotation: [0, yaw, 0],
    });
  escalator('Escalator FORWARD (speed up)', -12.2, 6, 0, '#22c55e');
  escalator('Escalator BACKWARD (slows)', -9.9, 3.5, 180, '#ef4444');
  // Trap buttons (cooldowns 3..10 s depending on the trap).
  const trapButton = (label: string, z: number, target: EditorEntity, cooldownMs: number) =>
    marker(label, 'button', [-10.9, 0, z], '#f59e0b', {
      layerId: 'hunt_pod',
      animation: { ...defaultAnimation(), radius: 2.2, cooldownMs, activatesEntityIds: [target.id], trigger: 'interact' },
    });
  trapButton('Trap: Spike Strip (4s)', 50, t1, 4000);
  trapButton('Trap: Crusher (7s)', 58, t2, 7000);
  trapButton('Trap: Laser Wall (10s)', 66, t3, 10000);
  trapButton('Trap: Rear Spikes (3s)', 84, t4, 3000);
  trapButton('Trap: Stone Saw (6s)', 92, t5, 6000);

  // ── Maze (recursive backtracker, fixed seed) ────────────────────────────
  const rand = mulberry32(0x6a09e667);
  const cw = MAZE_COLS;
  const ch = MAZE_ROWS;
  const open = new Set<string>(); // "r,c|r,c" passages
  const seen = new Set<string>();
  const key = (r: number, c: number) => `${r},${c}`;
  const link = (a: string, b: string) => open.add(a < b ? `${a}|${b}` : `${b}|${a}`);
  const isLinked = (a: string, b: string) => open.has(a < b ? `${a}|${b}` : `${b}|${a}`);
  const stack: Array<[number, number]> = [[0, Math.floor(cw / 2)]];
  seen.add(key(0, Math.floor(cw / 2)));
  while (stack.length) {
    const [r, c] = stack[stack.length - 1]!;
    const options = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const)
      .map(([dr, dc]) => [r + dr, c + dc] as [number, number])
      .filter(([nr, nc]) => nr >= 0 && nr < ch && nc >= 0 && nc < cw && !seen.has(key(nr, nc)));
    if (!options.length) {
      stack.pop();
      continue;
    }
    const [nr, nc] = options[Math.floor(rand() * options.length)]!;
    link(key(r, c), key(nr, nc));
    seen.add(key(nr, nc));
    stack.push([nr, nc]);
  }
  const mazeW = cw * CELL;
  const mazeD = ch * CELL;
  const cellX = (c: number) => -mazeW / 2 + CELL * (c + 0.5);
  const cellZ = (r: number) => MAZE_Z0 + CELL * (r + 0.5);
  floor('Maze Floor', 'hunt_maze', 0, MAZE_Z0 + mazeD / 2, mazeW + 2, mazeD + 2, '#3b3f5c');
  // Outer walls: entrance gap at row 0 (centre) and exit gap at the far end (centre).
  const midC = Math.floor(cw / 2);
  for (let c = 0; c < cw; c += 1) {
    if (c !== midC) box(`Maze Wall S ${c}`, 'hunt_maze', [cellX(c), 0, MAZE_Z0], [CELL + WALL_T, WALL_H, WALL_T], '#64748b');
    if (c !== midC) box(`Maze Wall N ${c}`, 'hunt_maze', [cellX(c), 0, MAZE_Z0 + mazeD], [CELL + WALL_T, WALL_H, WALL_T], '#64748b');
  }
  for (let r = 0; r < ch; r += 1) {
    box(`Maze Wall W ${r}`, 'hunt_maze', [-mazeW / 2, 0, cellZ(r)], [WALL_T, WALL_H, CELL + WALL_T], '#64748b');
    box(`Maze Wall E ${r}`, 'hunt_maze', [mazeW / 2, 0, cellZ(r)], [WALL_T, WALL_H, CELL + WALL_T], '#64748b');
  }
  // Inner walls wherever the generator did NOT open a passage.
  for (let r = 0; r < ch; r += 1) {
    for (let c = 0; c < cw; c += 1) {
      if (c + 1 < cw && !isLinked(key(r, c), key(r, c + 1))) {
        box(`Maze Wall V ${r}-${c}`, 'hunt_maze', [cellX(c) + CELL / 2, 0, cellZ(r)], [WALL_T, WALL_H, CELL + WALL_T], '#64748b');
      }
      if (r + 1 < ch && !isLinked(key(r, c), key(r + 1, c))) {
        box(`Maze Wall H ${r}-${c}`, 'hunt_maze', [cellX(c), 0, cellZ(r) + CELL / 2], [CELL + WALL_T, WALL_H, WALL_T], '#64748b');
      }
    }
  }
  // The maze exit — reaching it wins for the runners.
  const exitRow = ch - 1;
  marker('MAZE EXIT (Finish)', 'finish', [cellX(midC), 0, cellZ(exitRow)], '#22c55e', {
    primitive: 'box',
    collisionSize: [1, 1, 1],
    scale: [CELL * 0.8, 0.6, CELL * 0.8],
    solid: true,
  });
  // Trapper's advantage in the maze: a pair of escalators down the middle corridor.
  floor('Maze Track FORWARD', 'hunt_maze', cellX(midC) - 0.9, MAZE_Z0 + mazeD / 2, 1.6, mazeD - 6, '#22c55e', 0.05, {
    surface: { conveyor: true, conveyorSpeed: 6 },
  });
  floor('Maze Track BACKWARD', 'hunt_maze', cellX(midC) + 0.9, MAZE_Z0 + mazeD / 2, 1.6, mazeD - 6, '#ef4444', 0.05, {
    surface: { conveyor: true, conveyorSpeed: 3.5 },
    rotation: [0, 180, 0],
  });

  // ── Glass ceilings above the maze (dead & lazy players spawn here) ──────
  const glassY = 9;
  box('Glass Ceiling', 'hunt_maze', [0, glassY - 0.3, MAZE_Z0 + mazeD / 2], [mazeW + 4, 0.3, mazeD + 4], '#7dd3fc', { opacity: 0.22 });
  for (const x of [-mazeW / 2 - 1.5, mazeW / 2 + 1.5]) {
    box('Glass Rail', 'hunt_maze', [x, glassY, MAZE_Z0 + mazeD / 2], [0.3, 2, mazeD + 4], '#7dd3fc', { opacity: 0.18 });
  }

  // ── Light ───────────────────────────────────────────────────────────────
  for (const z of [10, 50, 90, 108, 138]) {
    marker(`Light ${z}`, 'light', [0, 6, z], '#fff7e0');
  }

  // ── Hunt anchors (SIM space) ────────────────────────────────────────────
  const sim = (x: number, y: number, z: number) => ({ x: z, y: x, z: y });
  const hunt = {
    enabled: true,
    buttonId: huntButton.id,
    // Finish platform: sim x = editor z (107), y = editor x (0).
    platform: { x: 107, y: 0, z: 0, width: 14, depth: 16, height: 3 },
    platformSpawns: [-6, -4, -2, 0, 2, 4, 6, 0].map((x, i) => sim(x, 0.1, 102 + (i % 2) * 2)),
    mazeSpawns: [-6, -3, 0, 3, 6, -1.5, 1.5, 4.5].map((x, i) => sim(x, 0.1, MAZE_Z0 + 2.2 + (i % 2) * 1.2)),
    glassSpawns: Array.from({ length: 12 }, (_, i) =>
      sim(-12 + (i % 6) * 4.8, glassY + 0.1, MAZE_Z0 + 8 + Math.floor(i / 6) * 14)
    ),
    trapperHuntSpawn: sim(6, 0.1, 110),
    trapperMazeSpawn: sim(0, 0.1, MAZE_Z0 + mazeD / 2),
    courseWindowSec: 60,
    pressWindowSec: 30,
    huntSec: 60,
    returnWindowSec: 60,
    roundLimitSec: 240,
    reminderEverySec: 5,
  };

  // Plain blocks become stone. What you use or fear keeps its colour.
  for (const e of entities) if (e.kind === 'prop' && e.primitive === 'box' && !e.customModelUrl) e.model = 'hammer-solid';
  trialStyle(entities);
  const kit: Kit = createKit();
  darkness(kit, 18, 86, 6, 78);
  const { line } = trialKit(kit);
  line([[0, 0, 101], [0, 0, 104]]);
  for (const e of kit.entities) entities.push({ ...e, id: id('scenery'), layerId: 'hunt_floor' });
  const now = new Date().toISOString();
  return {
    version: 1,
    name,
    gameMode: 'deathrun',
    gridSize: 1,
    environment: {
      ...DEFAULT_ENVIRONMENT,
      sky: 'custom', skyTextureUrl: skyTexture('void-violet'), particles: 'motes', skyColor: '#1f1930', fogColor: '#1c182b', fogDensity: 0.005, horizonColor: '#392c58', voidColor: '#08060f',
      floor: 'void', gridVisible: false, voidFogColor: '#1c182b', voidFogDensity: 0.005, voidFloorColor: '#1c182b', voidFloorOpacity: 0, voidShadowIntensity: 0, ambientIntensity: 1.1, sunIntensity: 1.7, sunColor: '#e6e2ff',
    },
    layers,
    entities,
    modeSettings: {
      deathrun: {
        ...DEFAULT_DEATHRUN_SETTINGS,
        warmupSec: 10,
        roundTimeSec: 240,
        maxRunners: 8,
        trapperEnabled: true,
        livesPerRunner: 0,
        trapCooldownSec: 5,
        // Dying takes you out of the round (you end up on the glass ceilings).
        checkpointRespawn: false,
        allowFly: false,
        hunt,
      },
    },
    meta: { createdAt: now, updatedAt: now },
  } as MapDocument;
}
