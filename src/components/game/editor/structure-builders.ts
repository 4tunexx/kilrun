/**
 * One-click level pieces made of Hammer boxes: rooms, stairs, platform runs and
 * a ready Horde arena. Pure, so each result is a single undo step.
 */
import { worldScaleToUvRepeat } from './editor-mesh';
import {
  defaultAnimation,
  defaultHealthFloor,
  defaultMonsterSpawn,
  entityWorldSize,
  generateId,
  HAMMER_SOLID_MODEL,
  type EditorEntity,
} from './map-document';

export type Vec3 = [number, number, number];

const FLOOR_H = 0.25;
const WALL_T = 0.4;

export interface BuildContext {
  /** Ground point the piece is centred on (Three space, y up). */
  at: Vec3;
  layerId: string;
}

function box(
  ctx: BuildContext,
  groupId: string,
  name: string,
  offset: Vec3,
  size: Vec3,
  color: string
): EditorEntity {
  return {
    id: generateId(),
    name,
    kind: 'prop',
    model: HAMMER_SOLID_MODEL,
    primitive: 'box',
    layerId: ctx.layerId,
    groupId,
    // Hammer boxes stand on their position.
    position: [ctx.at[0] + offset[0], ctx.at[1] + offset[1], ctx.at[2] + offset[2]],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    color,
    opacity: 1,
    visible: true,
    solid: true,
    collideMaterial: 'solid',
    collisionSize: size,
    textureWorldScale: 1,
    textureRepeat: worldScaleToUvRepeat(entityWorldSize(size, [1, 1, 1]), 1),
    animation: defaultAnimation(),
  };
}

export function marker(
  ctx: BuildContext,
  kind: EditorEntity['kind'],
  name: string,
  offset: Vec3,
  color: string,
  extra: Partial<EditorEntity> = {}
): EditorEntity {
  return {
    id: generateId(),
    name,
    kind,
    layerId: ctx.layerId,
    position: [ctx.at[0] + offset[0], ctx.at[1] + offset[1], ctx.at[2] + offset[2]],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    color,
    opacity: 1,
    visible: true,
    animation: defaultAnimation(),
    ...extra,
  };
}

const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Number.isFinite(v) ? v : min));

export interface RoomParams {
  width: number;
  depth: number;
  wallHeight: number;
  /** Gap in the front wall; 0 = closed. */
  doorWidth: number;
}

export function buildRoom(ctx: BuildContext, params: RoomParams): EditorEntity[] {
  const width = clamp(params.width, 3, 200);
  const depth = clamp(params.depth, 3, 200);
  const height = clamp(params.wallHeight, 0.5, 30);
  const door = clamp(params.doorWidth, 0, width - 1);
  const group = generateId('grp');
  const wall = (name: string, offset: Vec3, size: Vec3) => box(ctx, group, name, offset, size, '#64748b');
  const side = depth / 2 - WALL_T / 2;
  const out = [
    box(ctx, group, 'Floor', [0, 0, 0], [width, FLOOR_H, depth], '#475569'),
    wall('Wall back', [0, FLOOR_H, -side], [width, height, WALL_T]),
    wall('Wall left', [-width / 2 + WALL_T / 2, FLOOR_H, 0], [WALL_T, height, depth - WALL_T * 2]),
    wall('Wall right', [width / 2 - WALL_T / 2, FLOOR_H, 0], [WALL_T, height, depth - WALL_T * 2]),
  ];
  if (door <= 0) {
    out.push(wall('Wall front', [0, FLOOR_H, side], [width, height, WALL_T]));
  } else {
    const piece = (width - door) / 2;
    for (const dir of [-1, 1]) {
      out.push(
        wall(
          dir < 0 ? 'Wall front left' : 'Wall front right',
          [dir * (door / 2 + piece / 2), FLOOR_H, side],
          [piece, height, WALL_T]
        )
      );
    }
  }
  return out;
}

export interface StairParams {
  steps: number;
  width: number;
  stepHeight: number;
  stepDepth: number;
}

export function buildStairs(ctx: BuildContext, params: StairParams): EditorEntity[] {
  const steps = Math.round(clamp(params.steps, 2, 60));
  const width = clamp(params.width, 0.5, 50);
  const rise = clamp(params.stepHeight, 0.05, 0.4);
  const run = clamp(params.stepDepth, 0.2, 3);
  const group = generateId('grp');
  return Array.from({ length: steps }, (_, i) =>
    box(ctx, group, `Step ${i + 1}`, [0, 0, i * run], [width, rise * (i + 1), run], '#94a3b8')
  );
}

export interface PlatformRunParams {
  count: number;
  size: number;
  gap: number;
  /** Height gained from one platform to the next. */
  rise: number;
  /** Sideways swing of every other platform. */
  zigzag: number;
}

export function buildPlatformRun(ctx: BuildContext, params: PlatformRunParams): EditorEntity[] {
  const count = Math.round(clamp(params.count, 2, 80));
  const size = clamp(params.size, 0.5, 20);
  const gap = clamp(params.gap, 0, 8);
  const rise = clamp(params.rise, -1, 1);
  const zigzag = clamp(params.zigzag, 0, 8);
  const group = generateId('grp');
  return Array.from({ length: count }, (_, i) =>
    box(
      ctx,
      group,
      `Platform ${i + 1}`,
      [i === 0 ? 0 : (i % 2 ? 1 : -1) * zigzag, i * rise, i * (size + gap)],
      [size, FLOOR_H, size],
      i % 2 ? '#0ea5e9' : '#6366f1'
    )
  );
}

export interface ArenaParams {
  size: number;
  wallHeight: number;
  /** Enemy spawns spread around the edge. */
  enemySpawns: number;
}

/** A walled arena with four player starts, enemy spawns and a healing pad. */
export function buildHordeArena(ctx: BuildContext, params: ArenaParams): EditorEntity[] {
  const size = clamp(params.size, 14, 80);
  const spawns = Math.round(clamp(params.enemySpawns, 1, 12));
  const out = buildRoom(ctx, { width: size, depth: size, wallHeight: params.wallHeight, doorWidth: 0 });
  const reach = size / 2 - 2;
  for (let i = 0; i < 4; i++) {
    out.push(
      marker(ctx, 'start', `Player Spawn ${i + 1}`, [(i % 2) * 2 - 1, FLOOR_H, Math.floor(i / 2) * 2 - 1], '#22c55e')
    );
  }
  for (let i = 0; i < spawns; i++) {
    const angle = (i / spawns) * Math.PI * 2 + Math.PI / 4;
    // Onto the edge of a square, so spawns sit near the walls.
    const stretch = reach / Math.max(Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle)));
    out.push(
      marker(ctx, 'spawn_monster', `Enemy Spawn ${i + 1}`, [Math.cos(angle) * stretch, FLOOR_H, Math.sin(angle) * stretch], '#f43f5e', {
        monsterSpawn: defaultMonsterSpawn(),
      })
    );
  }
  out.push(
    marker(ctx, 'health_floor', 'Health Floor', [0, FLOOR_H, size / 4], '#34d399', {
      model: 'floor-square',
      scale: [2, 1, 2],
      healthFloor: defaultHealthFloor(),
    })
  );
  return out;
}

export interface ZigguratParams {
  /** Width of the bottom tier. */
  size: number;
  tiers: number;
  tierHeight: number;
}

/** Stacked tiers shrinking upwards: a centrepiece to climb, or cover. */
export function buildZiggurat(ctx: BuildContext, params: ZigguratParams): EditorEntity[] {
  const tiers = Math.round(clamp(params.tiers, 2, 12));
  const size = clamp(params.size, 3, 60);
  const rise = clamp(params.tierHeight, 0.1, 0.4);
  const group = generateId('grp');
  // Each tier is a stair-height step up, so it can be walked from the ground.
  return Array.from({ length: tiers }, (_, i) => {
    const side = size * (1 - i / tiers);
    return box(ctx, group, `Tier ${i + 1}`, [0, i * rise, 0], [side, rise, side], i % 2 ? '#94a3b8' : '#64748b');
  });
}

export interface PillarRingParams {
  count: number;
  radius: number;
  height: number;
  thickness: number;
}

export function buildPillarRing(ctx: BuildContext, params: PillarRingParams): EditorEntity[] {
  const count = Math.round(clamp(params.count, 3, 40));
  const radius = clamp(params.radius, 2, 60);
  const height = clamp(params.height, 0.5, 30);
  const t = clamp(params.thickness, 0.3, 6);
  const group = generateId('grp');
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    return box(ctx, group, `Pillar ${i + 1}`, [Math.cos(a) * radius, 0, Math.sin(a) * radius], [t, height, t], '#a8a29e');
  });
}

export interface BridgeParams {
  length: number;
  width: number;
  railHeight: number;
}

/** A walkway along +Z with low rails on both sides. */
export function buildBridge(ctx: BuildContext, params: BridgeParams): EditorEntity[] {
  const length = clamp(params.length, 2, 200);
  const width = clamp(params.width, 1, 30);
  const rail = clamp(params.railHeight, 0, 4);
  const group = generateId('grp');
  const out = [box(ctx, group, 'Deck', [0, 0, length / 2], [width, FLOOR_H, length], '#78716c')];
  if (rail > 0) {
    for (const dir of [-1, 1]) {
      out.push(
        box(ctx, group, dir < 0 ? 'Rail left' : 'Rail right', [dir * (width / 2 - 0.1), FLOOR_H, length / 2], [0.2, rail, length], '#a8a29e')
      );
    }
  }
  return out;
}

export interface CoverParams {
  count: number;
  area: number;
  maxHeight: number;
}

/** Scattered cover blocks. A fixed pattern, so building twice looks the same. */
export function buildCover(ctx: BuildContext, params: CoverParams): EditorEntity[] {
  const count = Math.round(clamp(params.count, 1, 60));
  const area = clamp(params.area, 6, 120);
  const maxH = clamp(params.maxHeight, 0.6, 4);
  const group = generateId('grp');
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  return Array.from({ length: count }, (_, i) => {
    const w = 1 + rnd() * 2;
    const d = 1 + rnd() * 2;
    const h = 0.6 + rnd() * (maxH - 0.6);
    return box(ctx, group, `Cover ${i + 1}`, [(rnd() - 0.5) * area, 0, (rnd() - 0.5) * area], [w, h, d], '#71717a');
  });
}

export interface ParkourParams {
  length: number;
  width: number;
  wallHeight: number;
}

/** A floor with a long wall each side: room to slide, jump and wall run. */
export function buildParkour(ctx: BuildContext, params: ParkourParams): EditorEntity[] {
  const length = clamp(params.length, 12, 120);
  const width = clamp(params.width, 5, 40);
  const wallH = clamp(params.wallHeight, 3, 20);
  const group = generateId('grp');
  const side = width / 2 + WALL_T / 2;
  const wall = '#475569';
  return [
    box(ctx, group, 'Course floor', [0, 0, 0], [width, FLOOR_H, length], '#334155'),
    box(ctx, group, 'Wall run left', [side, 0, 0], [WALL_T, wallH, length], wall),
    box(ctx, group, 'Wall run right', [-side, 0, 0], [WALL_T, wallH, length], wall),
    // A low block to hop, a third of the way along.
    box(ctx, group, 'Hurdle', [0, FLOOR_H, -length / 6], [width / 3, 0.8, 0.6], '#f59e0b'),
  ];
}
