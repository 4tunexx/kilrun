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
