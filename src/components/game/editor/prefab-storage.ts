import { clipBoxesUnderRamps, isRampPad } from './mesh-ramps';
import type { CsgLocalPad, EditorEntity, MapDocument } from './map-document';
import {
  ensureDeathrunSettings,
  entityExportsAsPlatform,
  ensureHazard,
  ensurePushBlock,
  ensureControlPoint,
  ensureCtfFlag,
  ensureTriggerZone,
  ensurePushRail,
  ensureSpinHazard,
  ensurePlatformMotion,
  ensureSolidFx,
  ensureReactive,
  ensureWaveAnchor,
  generateId,
  isHammerSolidEntity,
  isInvisibleMarkerKind,
  resolveCollideMaterial,
} from './map-document';
import type { KilrunMode } from '@/lib/game-modes';
import { normalizeKilrunMode } from '@/lib/game-modes';
import { resolveCatalogFootprint } from './prototype-catalog';
import { COLLISION_SEAM_SKIN, LAND_STEP_CLIMB, PLAYER_BODY_RADIUS } from '@shared/sim-constants';
import { fromPadLocal, padTopZAt } from '@shared/sim-core';
import { defaultSizeForHammer, hammerShapeCollisionPads, isHammerPrimitive } from './hammer-shapes';

const PREFAB_KEY = 'kilrun.prefabs.v1';
export const ACTIVE_PLAY_MAP_KEY = 'kilrun.activePlayMapId.v1';
const ACTIVE_PLAY_MAP_BY_MODE_KEY = 'kilrun.activePlayMapByMode.v1';

export interface PrefabStamp {
  id: string;
  name: string;
  createdAt: string;
  /** Entities relative to stamp origin (min corner / first entity). */
  entities: EditorEntity[];
}

export function listPrefabs(): PrefabStamp[] {
  if (typeof window === 'undefined') return [];
  try {
    return JSON.parse(localStorage.getItem(PREFAB_KEY) || '[]') as PrefabStamp[];
  } catch {
    return [];
  }
}

export function savePrefab(name: string, entities: EditorEntity[]): PrefabStamp {
  if (!entities.length) throw new Error('Select entities first');
  const origin = entities[0].position;
  const relative = entities.map((e) => ({
    ...e,
    id: generateId(),
    position: [
      e.position[0] - origin[0],
      e.position[1] - origin[1],
      e.position[2] - origin[2],
    ] as [number, number, number],
    animation: e.animation
      ? { ...e.animation, availableClips: [...e.animation.availableClips] }
      : undefined,
    playerAnims: e.playerAnims ? { ...e.playerAnims } : undefined,
    hazard: e.hazard ? { ...e.hazard } : undefined,
    jumpPad: e.jumpPad ? { ...e.jumpPad } : undefined,
    surface: e.surface ? { ...e.surface } : undefined,
    motion: e.motion
      ? {
          ...e.motion,
          offset: [...(e.motion.offset ?? [0, 0, 4])] as [number, number, number],
        }
      : undefined,
    teleport: e.teleport ? { ...e.teleport } : undefined,
    light: e.light ? { ...e.light } : undefined,
    monsterSpawn: e.monsterSpawn ? { ...e.monsterSpawn } : undefined,
    redZone: e.redZone ? { ...e.redZone } : undefined,
    revive: e.revive ? { ...e.revive } : undefined,
    healthFloor: e.healthFloor ? { ...e.healthFloor } : undefined,
    waveAnchor: e.waveAnchor ? { ...e.waveAnchor } : undefined,
    // Same aliasing risk as map-document.ts's cloneEntity — these were
    // previously left as shallow spread, sharing array/object references
    // between the source entity and the saved stamp.
    scale: [...e.scale] as [number, number, number],
    rotation: [...e.rotation] as [number, number, number],
    spinHazard: e.spinHazard ? { ...e.spinHazard, size: [...e.spinHazard.size] as [number, number, number] } : undefined,
    pushRail: e.pushRail ? { ...e.pushRail } : undefined,
    pushBlock: e.pushBlock ? { ...e.pushBlock } : undefined,
    interact: e.interact ? { ...e.interact } : undefined,
    csgPads: e.csgPads ? e.csgPads.map((p) => ({ ...p })) : undefined,
    meshCollisionPads: e.meshCollisionPads ? e.meshCollisionPads.map((p) => ({ ...p })) : undefined,
    collisionSize: e.collisionSize ? ([...e.collisionSize] as [number, number, number]) : undefined,
  }));
  const stamp: PrefabStamp = {
    // Millisecond-timestamp-only IDs could collide on rapid double-fires of
    // the save action (same ms → same id), corrupting deletePrefab (which
    // matches by id) and React list keys. generateId() adds a random
    // component so this can't happen.
    id: generateId('prefab'),
    name,
    createdAt: new Date().toISOString(),
    entities: relative,
  };
  const next = [stamp, ...listPrefabs()].slice(0, 40);
  localStorage.setItem(PREFAB_KEY, JSON.stringify(next));
  return stamp;
}

export function deletePrefab(id: string) {
  localStorage.setItem(PREFAB_KEY, JSON.stringify(listPrefabs().filter((p) => p.id !== id)));
}

export function instantiatePrefab(
  stamp: PrefabStamp,
  at: [number, number, number],
  layerId: string
): EditorEntity[] {
  return stamp.entities.map((e) => ({
    ...e,
    id: generateId(),
    layerId,
    position: [
      at[0] + e.position[0],
      at[1] + e.position[1],
      at[2] + e.position[2],
    ] as [number, number, number],
    animation: e.animation
      ? { ...e.animation, availableClips: [...(e.animation.availableClips ?? [])] }
      : undefined,
    playerAnims: e.playerAnims ? { ...e.playerAnims } : undefined,
    hazard: e.hazard ? { ...e.hazard } : undefined,
    jumpPad: e.jumpPad ? { ...e.jumpPad } : undefined,
    surface: e.surface ? { ...e.surface } : undefined,
    motion: e.motion
      ? {
          ...e.motion,
          offset: [...(e.motion.offset ?? [0, 0, 4])] as [number, number, number],
        }
      : undefined,
    teleport: e.teleport ? { ...e.teleport } : undefined,
    light: e.light ? { ...e.light } : undefined,
    monsterSpawn: e.monsterSpawn ? { ...e.monsterSpawn } : undefined,
    redZone: e.redZone ? { ...e.redZone } : undefined,
    revive: e.revive ? { ...e.revive } : undefined,
    healthFloor: e.healthFloor ? { ...e.healthFloor } : undefined,
    waveAnchor: e.waveAnchor ? { ...e.waveAnchor } : undefined,
    scale: [...e.scale] as [number, number, number],
    rotation: [...e.rotation] as [number, number, number],
    spinHazard: e.spinHazard ? { ...e.spinHazard, size: [...e.spinHazard.size] as [number, number, number] } : undefined,
    pushRail: e.pushRail ? { ...e.pushRail } : undefined,
    pushBlock: e.pushBlock ? { ...e.pushBlock } : undefined,
    interact: e.interact ? { ...e.interact } : undefined,
    csgPads: e.csgPads ? e.csgPads.map((p) => ({ ...p })) : undefined,
    meshCollisionPads: e.meshCollisionPads ? e.meshCollisionPads.map((p) => ({ ...p })) : undefined,
    collisionSize: e.collisionSize ? ([...e.collisionSize] as [number, number, number]) : undefined,
  }));
}

function readActiveByMode(): Partial<Record<KilrunMode, string>> {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(localStorage.getItem(ACTIVE_PLAY_MAP_BY_MODE_KEY) || '{}') as Partial<
      Record<KilrunMode, string>
    >;
  } catch {
    return {};
  }
}

function writeActiveByMode(map: Partial<Record<KilrunMode, string>>) {
  localStorage.setItem(ACTIVE_PLAY_MAP_BY_MODE_KEY, JSON.stringify(map));
}

/** Legacy single active map (Deathrun). Prefer setActivePlayMapIdForMode. */
export function setActivePlayMapId(id: string | null) {
  setActivePlayMapIdForMode('deathrun', id);
}

export function getActivePlayMapId(): string | null {
  return getActivePlayMapIdForMode('deathrun');
}

export function setActivePlayMapIdForMode(mode: KilrunMode, id: string | null) {
  if (typeof window === 'undefined') return;
  const m = normalizeKilrunMode(mode);
  const next = { ...readActiveByMode() };
  if (id) next[m] = id;
  else delete next[m];
  writeActiveByMode(next);
  // Keep legacy key in sync for Deathrun so older clients still work.
  if (m === 'deathrun') {
    if (id) localStorage.setItem(ACTIVE_PLAY_MAP_KEY, id);
    else localStorage.removeItem(ACTIVE_PLAY_MAP_KEY);
  }
}

export function getActivePlayMapIdForMode(mode: KilrunMode): string | null {
  if (typeof window === 'undefined') return null;
  const m = normalizeKilrunMode(mode);
  const byMode = readActiveByMode()[m];
  if (byMode) return byMode;
  // Migrate legacy Deathrun key once.
  if (m === 'deathrun') {
    const legacy = localStorage.getItem(ACTIVE_PLAY_MAP_KEY);
    if (legacy) {
      setActivePlayMapIdForMode('deathrun', legacy);
      return legacy;
    }
  }
  return null;
}

/** Editor Three (Y-up) → server sim (x forward, y lateral, z height). */
export type SimPlatformKind =
  | 'solid'
  | 'checkpoint'
  | 'jumpPad'
  | 'finish'
  | 'ice'
  | 'conveyor'
  | 'water'
  | 'sand';

export interface SimPlatformBlueprint {
  x: number;
  y: number;
  z: number;
  width: number;
  depth: number;
  kind?: SimPlatformKind;
  /** True for pads meant to be walked over, never blocked against sideways
   * (floors, stair/ramp treads, jump pads, ice/conveyor/sand) — see the
   * matching field/comment on SimPad in src/lib/platformer-sim.ts. */
  topOnly?: boolean;
  boost?: number;
  height?: number;
  conveyorSpeed?: number;
  conveyorDirX?: number;
  conveyorDirY?: number;
  /** Optional editor entity id — client can move the mesh with the pad. */
  entityId?: string;
  /** True for a Solid door wired to a Button — starts closed, opens on activation. */
  doorControlled?: boolean;
  /** Authored vanish / unveil FX (copied from the source entity). */
  fx?: import('@shared/solid-fx').SolidFxConfig;
  /** Reaction material authored on the source entity (breaks, explodes, burns…). */
  reactive?: import('@shared/reactive-material').ReactiveConfig;
  /** Visual AABB relative to this pad — Solid FX proximity (not collision). */
  fxVol?: {
    ox: number;
    oy: number;
    oz: number;
    width: number;
    depth: number;
    height: number;
  };
  /** Yaw radians in sim XY — OBB colliders on the server. */
  rotYaw?: number;
  /** True analytic ramp support — dz per unit of LOCAL x/y (post-rotYaw).
   * 0/0 = flat. Lets one pad be a genuinely continuous sloped surface. */
  slopeGradX?: number;
  slopeGradY?: number;
  /** Moving platform (sim space): home = rest pose, amp = B-home. */
  motionPeriodMs?: number;
  motionPhaseMs?: number;
  motionAmpX?: number;
  motionAmpY?: number;
  motionAmpZ?: number;
}

export interface SimHazardBlueprint {
  id: string;
  kind?: 'saw' | 'laser' | 'crusher' | 'spike' | 'damage';
  x: number;
  y: number;
  z: number;
  width: number;
  /** Sim Y extent (Three X). When omitted, width is used. */
  depth?: number;
  height: number;
  damage: number;
  intervalMs: number;
  activeMs?: number;
  alwaysActive: boolean;
  buttonControlled?: boolean;
  instantKill: boolean;
  /** Rotating hazard visual / feel (client). */
  spinSpeed?: number;
  spinAxis?: 'x' | 'y' | 'z';
}

/** Competitive payload rail + block. */
export interface SimPushPayloadBlueprint {
  railId: string;
  blockId: string;
  /** Rail center in sim coords. */
  x: number;
  y: number;
  z: number;
  /** Rail yaw in radians (along length). */
  yaw: number;
  length: number;
  width: number;
  /** 0 = Team A end, 1 = Team B end. */
  t: number;
  pushStrength: number;
  pushRadius: number;
  winEpsilon: number;
  blockModelUrl?: string;
  blockModelId?: string;
}

export interface SimFinishBlueprint {
  id: string;
  x: number;
  y: number;
  z: number;
  width: number;
  depth: number;
  height: number;
}

export interface SimButtonBlueprint {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  activatesObstacleIds: string[];
  holdMs: number;
  cooldownMs: number;
}

export interface SimTeleportBlueprint {
  id: string;
  x: number;
  y: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  cooldownMs: number;
}

export interface SimWorldBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function entityScaledSize(e: EditorEntity): { sizeX: number; sizeY: number; sizeZ: number } {
  const foot = resolveCatalogFootprint(e) ?? ([2, 2, 2] as [number, number, number]);
  return {
    sizeX: Math.abs(foot[0] * Math.abs(e.scale[0])),
    sizeY: Math.abs(foot[1] * Math.abs(e.scale[1])),
    sizeZ: Math.abs(foot[2] * Math.abs(e.scale[2])),
  };
}

/** Sim-space AABB extents (width along sim X = Three Z, depth along sim Y = Three X). */
function entitySimAabb(
  e: EditorEntity,
  mins: { width?: number; depth?: number; height?: number } = {}
) {
  const { sizeX, sizeY, sizeZ } = entityScaledSize(e);
  return {
    width: Math.max(mins.width ?? 0.4, sizeZ),
    depth: Math.max(mins.depth ?? 0.4, sizeX),
    height: Math.max(mins.height ?? 0.4, sizeY),
  };
}

function entityToPad(e: EditorEntity): SimPlatformBlueprint {
  const [tx, ty, tz] = e.position;
  // Prefer measured GLB size, then catalog footprint, then a flat 2-unit
  // (Kenney prototype grid unit) legacy guess. `foot` is always an UNSCALED
  // local size — it gets multiplied by e.scale exactly once below. The old
  // fallback baked `* Math.abs(e.scale)` into the guess itself and then this
  // same multiplication happened again on the next line, squaring the
  // effective scale (e.g. a prop scaled 3x got a collision box 9x too big —
  // "massive gap walking into any solid" for any custom/model-library prefab
  // that hadn't finished its async GLB measurement yet).
  const { sizeX: rawX, sizeY: rawY, sizeZ: rawZ } = entityScaledSize(e);
  const jump = e.jumpPad?.enabled || e.kind === 'jump_pad';
  const mat = resolveCollideMaterial(e);
  const ice = mat === 'ice' || !!e.surface?.ice;
  const conveyor = !!e.surface?.conveyor;
  let kind: SimPlatformKind = 'solid';
  if (e.kind === 'finish') kind = 'finish';
  else if (e.kind === 'checkpoint') kind = 'checkpoint';
  else if (jump) kind = 'jumpPad';
  else if (conveyor) kind = 'conveyor';
  else if (ice) kind = 'ice';
  else if (mat === 'water') kind = 'water';
  else if (mat === 'sand') kind = 'sand';

  const model = e.model ?? '';
  const isHammerSolid = isHammerSolidEntity(e);
  // Hammer++ / box solids are authoring volumes — always full collision when marked
  // solid (even short blocks). Do NOT force top-only for sizeY < 0.6.
  const topOnly =
    !isHammerSolid &&
    (e.kind === 'finish' ||
      e.kind === 'checkpoint' ||
      e.kind === 'jump_pad' ||
      jump ||
      ice ||
      conveyor ||
      mat === 'sand' ||
      !!e.teleport?.enabled ||
      model.includes('floor') ||
      model.startsWith('platform'));
  // Water keeps full volume so deep pools can swim; floors stay thin tops.
  // NOTE: this intentionally does NOT include wantsSolidVolume — every
  // placed prop defaults to Material 'solid' (resolveCollideMaterial), so
  // that used to make wallLike true for virtually everything (crates, slabs,
  // decor), forcing a 1.0m-tall collision box on objects with no "wall"
  // shape at all. wallLike now only fires for things that are actually
  // wall-shaped by name/kind or genuinely tall by measurement.
  const wallLike =
    !topOnly &&
    (isHammerSolid ||
      model.startsWith('wall') ||
      model.startsWith('column') ||
      model.includes('door') ||
      e.kind === 'door' ||
      rawY >= 1.0);
  // Floors keep a wider min footprint so tiny pads stay standable. Walls/solids
  // must keep authored thickness — inflating thin walls (e.g. 0.25 → 0.35) is
  // what made Play Test stop a full tile short of the visible mesh.
  const minXZ = topOnly ? 0.35 : 0.05;
  // Hand-placed Hammer solids / wall props are rarely aligned to sub-mm
  // precision — two abutting boxes that just barely touch can leave a
  // floating-point seam the player slips through at the join. Pad every
  // full-collision (non-top-only) box by a small skin on each side so
  // neighboring pieces always overlap slightly instead of only touching.
  // Top-only floors/pads keep their exact footprint (standability, not a
  // seam concern).
  const SEAM_SKIN = COLLISION_SEAM_SKIN;
  const sizeX = Math.max(minXZ, rawX) + (topOnly ? 0 : SEAM_SKIN * 2);
  const sizeY = Math.max(0.12, rawY);
  const sizeZ = Math.max(minXZ, rawZ) + (topOnly ? 0 : SEAM_SKIN * 2);
  // True OBB yaw on the server — keep local extents (do not expand AABB).
  const yaw = ((e.rotation?.[1] ?? 0) * Math.PI) / 180;
  // `height` is ONLY the blocking volume's downward extent (topZ - height =
  // bottomZ) — it decides whether a short prop counts as a climbable curb
  // (<=LAND_STEP_CLIMB) or a full wall in resolveSolids' step-up check. It
  // must NEVER move topZ (the surface the player actually stands/glues to):
  // this used to feed straight into topZ below, so any prop that fell into
  // the wallLike/wantsSolidVolume buckets got its *visible standing surface*
  // shoved up to floor+1.0m / floor+0.8m regardless of its real measured
  // height — e.g. a 0.2m-tall slab reported flush at z=floor+1.0, a full
  // meter above the mesh you can see. That's the "floating on top of
  // prefabs" + "massive gap walking into solids" bug: the physics thought it
  // was flush (Δz-top=0.00) against a phantom box the eye can't see.
  const height =
    mat === 'water'
      ? Math.max(0.5, sizeY)
      : topOnly
        ? Math.min(0.35, Math.max(0.2, sizeY))
        : isHammerSolid
          ? // Full authored height (even thin walls must side-collide).
            Math.max(0.4, sizeY)
          : wallLike
            ? Math.max(1.0, sizeY)
            : Math.max(0.12, sizeY);
  // topZ is always the real, measured top of the mesh (ty + sizeY) — matching
  // exactly what the player sees rendered — except for water, whose surface
  // is deliberately allowed to sit above a thin pool floor so the space is
  // actually swimmable. All catalog models are bottom-aligned at position.y
  // (plantLocalFeet in editor-mesh.ts shifts every loaded mesh so its AABB
  // base sits at y=0 relative to the entity), so ty + sizeY is exactly the
  // visible top face for every kind — solid, wall, hammer, or top-only.
  // Use the REAL scaled height (rawY), not `sizeY`: sizeY is floored to 0.12 so
  // the blocking volume is never degenerate, but feeding that floor into the
  // stand surface lifted every flat plane (floor-square etc., true height ~0)
  // 12 cm above the mesh — the character visibly hovered. A tiny epsilon keeps
  // the surface from being exactly coplanar with the mesh (z-fight / snap jitter).
  // A bare checkpoint marker is a trigger, not a block: its surface sits just under the floor it
  // was placed on, so walking past saves it and there is no invisible ledge to land on.
  const bareCheckpoint = e.kind === 'checkpoint' && !e.model && !e.customModelUrl && !e.primitive;
  const topZ = bareCheckpoint ? ty - 0.02 : mat === 'water' ? ty + height : ty + Math.max(0.001, rawY);

  const dirSimX = Math.cos(yaw);
  const dirSimY = Math.sin(yaw);

  const motion = ensurePlatformMotion(e);
  // Three offset → sim: x_sim = z_three, y_sim = x_three, z_sim = y_three
  const [ox, oy, oz] = motion.offset;
  const ampSimX = oz;
  const ampSimY = ox;
  const ampSimZ = oy;

  return {
    x: tz,
    y: tx,
    z: topZ,
    width: sizeZ,
    depth: sizeX,
    kind,
    topOnly: topOnly || undefined,
    boost: jump ? Math.max(4, e.jumpPad?.boost ?? 14) : undefined,
    height,
    conveyorSpeed: conveyor ? Math.max(0.5, e.surface?.conveyorSpeed ?? 4) : undefined,
    conveyorDirX: conveyor ? dirSimX : undefined,
    conveyorDirY: conveyor ? dirSimY : undefined,
    rotYaw: yaw,
    entityId: e.id,
    ...(motion.enabled
      ? {
          motionPeriodMs: motion.periodMs,
          motionPhaseMs: motion.phaseMs,
          motionAmpX: ampSimX,
          motionAmpY: ampSimY,
          motionAmpZ: ampSimZ,
        }
      : {}),
  };
}

/**
 * Expand stairs/ramps into stepped solid pads so players can climb the mesh
 * instead of walking through a single thin top slab.
 */
export function stairEntityToSimPads(stairs: EditorEntity, steps = 18): SimPlatformBlueprint[] {
  const [sx, sy, sz] = stairs.position;
  const yaw = ((stairs.rotation?.[1] ?? 0) * Math.PI) / 180;
  // `foot` is an unscaled local size, multiplied by stairs.scale exactly
  // once below — see the matching fix/comment in entityToPad above.
  const foot =
    resolveCatalogFootprint(stairs) ?? ([2, 2, 2] as [number, number, number]);
  const run = Math.max(1.2, foot[2] * Math.abs(stairs.scale[2]));
  const rise = Math.max(0.6, foot[1] * Math.abs(stairs.scale[1]));
  const width = Math.max(0.8, foot[0] * Math.abs(stairs.scale[0]));
  // Fixed step counts break on tall/steep stairs: e.g. 14 steps over a
  // 12-unit rise is ~0.86 per step, above LAND_STEP_CLIMB (0.75) — the
  // server can't smoothly climb/descend that seam. Scale up only when the
  // requested/default count would leave steps too tall — a named "stairs"
  // catalog prop is visually already discrete steps (not a smooth ramp), so
  // there's no benefit to subdividing further than that once each step is
  // already climbable in one motion; unlike rampEntityToSimPads (hand-tilted
  // solids meant to look like a continuous slope), this doesn't need the
  // extra visual-smoothness margin.
  const targetStepRise = LAND_STEP_CLIMB * 0.6;
  const n = Math.max(4, Math.min(64, Math.round(Math.max(steps, rise / targetStepRise))));
  const stepRun = run / n;
  const stepRise = rise / n;
  const mat = resolveCollideMaterial(stairs);
  let kind: SimPlatformKind = 'solid';
  if (mat === 'ice') kind = 'ice';
  else if (mat === 'water') kind = 'water';
  else if (mat === 'sand') kind = 'sand';

  const pads: SimPlatformBlueprint[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const along = (t - 0.5) * run;
    const px = sx + Math.sin(yaw) * along;
    const pz = sz + Math.cos(yaw) * along;
    const topY = sy - rise * 0.5 + (i + 1) * stepRise;
    const stepW = Math.max(0.45, stepRun * 0.95);
    const absC = Math.abs(Math.cos(yaw));
    const absS = Math.abs(Math.sin(yaw));
    const worldSizeX = width * absC + stepW * absS;
    const worldSizeZ = width * absS + stepW * absC;
    pads.push({
      x: pz,
      y: px,
      z: topY,
      width: worldSizeZ,
      depth: worldSizeX,
      kind,
      // Each individual step must not block sideways or climbing the
      // staircase would mean bumping into every riser instead of walking
      // up — see the topOnly comment on resolveSolids in platformer-sim.ts.
      topOnly: true,
      height: Math.min(0.35, Math.max(0.18, stepRise * 0.85)),
      // Steps are already yaw-baked into AABB; leave rotYaw 0.
      rotYaw: 0,
    });
  }
  return pads;
}

/**
 * One analytic slope pad for a catalog ramp model (same footprint + rise/run
 * convention as stairEntityToSimPads, but continuous so walking up is smooth).
 */
export function rampModelToSlopePad(ramp: EditorEntity): SimPlatformBlueprint {
  const [sx, sy, sz] = ramp.position;
  const yaw = ((ramp.rotation?.[1] ?? 0) * Math.PI) / 180;
  const foot = resolveCatalogFootprint(ramp) ?? ([2, 2, 2] as [number, number, number]);
  const run = Math.max(1.2, foot[2] * Math.abs(ramp.scale[2]));
  const rise = Math.max(0.6, foot[1] * Math.abs(ramp.scale[1]));
  const width = Math.max(0.8, foot[0] * Math.abs(ramp.scale[0]));
  const mat = resolveCollideMaterial(ramp);
  const kind: SimPlatformKind = mat === 'ice' ? 'ice' : mat === 'water' ? 'water' : mat === 'sand' ? 'sand' : 'solid';
  return {
    // sim x = three z, sim y = three x; the ramp's local +x (uphill) is the along direction.
    x: sz,
    y: sx,
    z: sy,
    width: run,
    depth: width,
    rotYaw: yaw,
    kind,
    topOnly: true,
    height: 0.3,
    slopeGradX: rise / run,
    slopeGradY: 0,
  };
}

/**
 * Rotate a local-space point by an entity's full [x,y,z] Euler rotation
 * (degrees), matching three.js's default 'XYZ' Euler order. The resulting
 * rotation matrix applies Z, then Y, then X to a local-space point.
 */
function rotateLocalXYZ(
  [x, y, z]: [number, number, number],
  [rxDeg, ryDeg, rzDeg]: [number, number, number]
): [number, number, number] {
  const rx = (rxDeg * Math.PI) / 180;
  const ry = (ryDeg * Math.PI) / 180;
  const rz = (rzDeg * Math.PI) / 180;
  const x1 = x * Math.cos(rz) - y * Math.sin(rz);
  const y1 = x * Math.sin(rz) + y * Math.cos(rz);
  const x2 = x1 * Math.cos(ry) + z * Math.sin(ry);
  const z2 = -x1 * Math.sin(ry) + z * Math.cos(ry);
  return [x2, y1 * Math.cos(rx) - z2 * Math.sin(rx), y1 * Math.sin(rx) + z2 * Math.cos(rx)];
}

function entityEulerDeg(e: EditorEntity): [number, number, number] {
  return [e.rotation?.[0] ?? 0, e.rotation?.[1] ?? 0, e.rotation?.[2] ?? 0];
}

/** Smallest angle to 0°/360° — 180° flip is NOT "near zero". */
function wrapDeltaDeg(deg: number): number {
  const x = ((deg % 360) + 360) % 360;
  return Math.min(x, 360 - x);
}

function pitchRollNearZero(rotDeg: [number, number, number]): boolean {
  return wrapDeltaDeg(rotDeg[0]) < 3 && wrapDeltaDeg(rotDeg[2]) < 3;
}

/** Degrees local +Y tilts away from world vertical (0 = upright or 180° flip). */
function localUpTiltDeg(rotDeg: [number, number, number]): number {
  const up = rotateLocalXYZ([0, 1, 0], rotDeg);
  return (Math.acos(Math.min(1, Math.abs(up[1]))) * 180) / Math.PI;
}

function solidPadKind(e: EditorEntity): SimPlatformKind {
  const mat = resolveCollideMaterial(e);
  if (mat === 'ice') return 'ice';
  if (mat === 'water') return 'water';
  if (mat === 'sand') return 'sand';
  return 'solid';
}

/**
 * Tightest sim footprint around local points of a rotated entity: a box turned
 * with the object (along its most horizontal axis). A world-axis box around a
 * ramp or tilted block that is also turned 45° is mostly empty space the player
 * can't walk into.
 */
function orientedFootprint(
  origin: [number, number, number],
  rotDeg: [number, number, number],
  points: Array<[number, number, number]>
) {
  const ax = rotateLocalXYZ([1, 0, 0], rotDeg);
  const az = rotateLocalXYZ([0, 0, 1], rotDeg);
  const yaw =
    Math.hypot(az[0], az[2]) >= Math.hypot(ax[0], ax[2])
      ? Math.atan2(az[0], az[2])
      : Math.atan2(-ax[2], ax[0]);
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const p of points) {
    const [x, y, z] = rotateLocalXYZ(p, rotDeg);
    const local = [x * sin + z * cos, x * cos - z * sin, origin[1] + y];
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i], local[i]);
      hi[i] = Math.max(hi[i], local[i]);
    }
  }
  const along = (lo[0] + hi[0]) / 2;
  const across = (lo[1] + hi[1]) / 2;
  return {
    // sim x = three z, sim y = three x
    x: origin[2] + along * cos - across * sin,
    y: origin[0] + along * sin + across * cos,
    width: hi[0] - lo[0],
    depth: hi[1] - lo[1],
    rotYaw: yaw,
    minY: lo[2],
    maxY: hi[2],
  };
}

/** A world-space height gradient (sim x, y) expressed in a pad turned by `yaw`. */
function slopeInPadFrame(gradX: number, gradY: number, yaw: number) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return { slopeGradX: gradX * c + gradY * s, slopeGradY: -gradX * s + gradY * c };
}

/** Full-volume sim pad from a world AABB. Tops may be clamped below `topY`. */
function volumePadFromFootprint(
  box: ReturnType<typeof orientedFootprint>,
  kind: SimPlatformKind,
  topY: number
): SimPlatformBlueprint | null {
  const height = topY - box.minY;
  if (!(height > 0.06)) return null;
  const SEAM = kind === 'solid' ? COLLISION_SEAM_SKIN : 0;
  return {
    x: box.x,
    y: box.y,
    z: topY,
    width: Math.max(0.04, box.width) + SEAM * 2,
    depth: Math.max(0.04, box.depth) + SEAM * 2,
    height,
    rotYaw: box.rotYaw,
    kind,
  };
}

/**
 * Keep every fill slice at or below the walkable slope everywhere the player's
 * body can touch it. A slice taller than the plane anywhere under its footprint
 * made the step-up rule in resolveSolidPads lift the player onto it and the
 * ground glue pull them back — the up/down hopping when running up a ramp.
 */
function capVolumeBelowSlope(
  volume: SimPlatformBlueprint[],
  slope: SimPlatformBlueprint
): SimPlatformBlueprint[] {
  const out: SimPlatformBlueprint[] = [];
  for (const p of volume) {
    const hw = p.width / 2 + PLAYER_BODY_RADIUS;
    const hd = p.depth / 2 + PLAYER_BODY_RADIUS;
    let low = Infinity;
    for (const sx of [-hw, hw]) {
      for (const sy of [-hd, hd]) {
        const c = fromPadLocal(sx, sy, p.x, p.y, p.rotYaw || 0);
        low = Math.min(low, padTopZAt(slope, c.x, c.y));
      }
    }
    const top = Math.min(p.z, low);
    const height = (p.height ?? 0) - (p.z - top);
    if (height > 0.06) out.push({ ...p, z: top, height });
  }
  return out;
}

/**
 * Fill a local box with thin slices so a pitched/rolled solid still blocks
 * sideways after world-AABB conversion (one big AABB would be a phantom wall
 * under a ramp). Slice tops are clamped to the walkable local face so they
 * never poke above the analytic slope pad.
 */
function sliceBoxVolumePads(
  origin: [number, number, number],
  rotDeg: [number, number, number],
  halfX: number,
  yMin: number,
  yMax: number,
  halfZ: number,
  topLocalY: number,
  alongZ: boolean,
  kind: SimPlatformKind
): SimPlatformBlueprint[] {
  const span = alongZ ? halfZ * 2 : halfX * 2;
  const n = Math.max(8, Math.min(24, Math.round(span / 0.28)));
  const pads: SimPlatformBlueprint[] = [];
  for (let i = 0; i < n; i++) {
    const t0 = i / n;
    const t1 = (i + 1) / n;
    const a0 = (alongZ ? -halfZ : -halfX) + t0 * span;
    const a1 = (alongZ ? -halfZ : -halfX) + t1 * span;
    const xs: [number, number] = alongZ ? [-halfX, halfX] : [a0, a1];
    const zs: [number, number] = alongZ ? [a0, a1] : [-halfZ, halfZ];
    const body: Array<[number, number, number]> = [];
    const topFace: Array<[number, number, number]> = [];
    for (const sx of xs) {
      for (const sz of zs) {
        body.push([sx, yMin, sz], [sx, yMax, sz]);
        topFace.push([sx, topLocalY, sz]);
      }
    }
    const box = orientedFootprint(origin, rotDeg, body);
    let walkTop = Infinity;
    for (const p of topFace) {
      walkTop = Math.min(walkTop, origin[1] + rotateLocalXYZ(p, rotDeg)[1]);
    }
    const pad = volumePadFromFootprint(box, kind, Math.min(box.maxY, walkTop));
    if (pad) pads.push(pad);
  }
  return pads;
}

/**
 * Full visual AABB in sim space so Solid FX proximity matches the mesh
 * (and the cyan marker), not a thin ramp walking slab.
 */
export function entityFxVolume(e: EditorEntity): {
  x: number;
  y: number;
  z: number;
  width: number;
  depth: number;
  height: number;
} {
  const [ex, ey, ez] = e.position;
  const { sizeX, sizeY, sizeZ } = entityScaledSize(e);
  const hx = sizeX / 2;
  const hz = sizeZ / 2;
  const hammer = isHammerSolidEntity(e);
  const yMin = hammer ? 0 : -sizeY / 2;
  const yMax = hammer ? sizeY : sizeY / 2;
  const rot: [number, number, number] = [
    e.rotation?.[0] ?? 0,
    e.rotation?.[1] ?? 0,
    e.rotation?.[2] ?? 0,
  ];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const ly of [yMin, yMax]) {
    for (const lx of [-hx, hx]) {
      for (const lz of [-hz, hz]) {
        const [rx, ry, rz] = rotateLocalXYZ([lx, ly, lz], rot);
        minX = Math.min(minX, ex + rx);
        maxX = Math.max(maxX, ex + rx);
        minY = Math.min(minY, ey + ry);
        maxY = Math.max(maxY, ey + ry);
        minZ = Math.min(minZ, ez + rz);
        maxZ = Math.max(maxZ, ez + rz);
      }
    }
  }
  return {
    x: (minZ + maxZ) / 2,
    y: (minX + maxX) / 2,
    z: maxY,
    width: Math.max(0.25, maxZ - minZ),
    depth: Math.max(0.25, maxX - minX),
    height: Math.max(0.25, maxY - minY),
  };
}

/**
 * A block tilted on pitch/roll (not just yaw) reads as a ramp visually, but
 * `entityToPad`'s single AABB only accounts for yaw — pitch/roll are
 * silently dropped, so the collision box stays flat while the mesh looks
 * sloped. That's "can't walk up ramps, have to jump onto the top."
 *
 * A 180° Flip or 90° stand-up is NOT a ramp: local Y is still world-vertical
 * (or horizontal). Treating those as ramps used to emit a 0.3m topOnly slab,
 * so a flipped solid looked solid and played walk-through.
 */
function isTiltedRampSolid(e: EditorEntity): boolean {
  // Only called from entityToCollisionPads, which is only reached for
  // entities that already passed the collision-eligibility filters upstream
  // (entityExportsAsPlatform / the legacy fallback) — this entity WILL
  // produce a solid pad either way. Gating this further on Material ===
  // 'solid' (or Hammer-only) meant a tilted prop with the default material,
  // or a non-Hammer catalog piece someone rotated by hand, silently fell
  // back to entityToPad's flat yaw-only AABB instead of the accurate sloped
  // pad below — "some ramps work, some don't" depending on a checkbox that
  // has nothing to do with whether the mesh is actually tilted.
  const tilt = localUpTiltDeg(entityEulerDeg(e));
  // 0° = upright or upside-down flip. ~90° = on its side (a wall). A walkable
  // ramp sits strictly between those.
  return tilt > 3 && tilt < 85;
}

/** 90° wall / 180° flip: full mesh AABB, not a walk-over slab. */
function rotatedSolidToSimPads(e: EditorEntity): SimPlatformBlueprint[] {
  const base = entityToPad(e);
  const { sizeX, sizeY, sizeZ } = entityScaledSize(e);
  // Meshes are bottom-aligned on their pivot, so the box hangs off it too.
  const corners: Array<[number, number, number]> = [];
  for (const x of [-sizeX / 2, sizeX / 2])
    for (const y of [0, sizeY])
      for (const z of [-sizeZ / 2, sizeZ / 2]) corners.push([x, y, z]);
  const box = orientedFootprint(e.position, entityEulerDeg(e), corners);
  const skin = base.topOnly ? 0 : COLLISION_SEAM_SKIN * 2;
  return [
    {
      ...base,
      x: box.x,
      y: box.y,
      z: box.maxY,
      width: Math.max(0.05, box.width) + skin,
      depth: Math.max(0.05, box.depth) + skin,
      height: Math.max(0.12, box.maxY - box.minY),
      rotYaw: box.rotYaw,
      slopeGradX: undefined,
      slopeGradY: undefined,
      topOnly: isHammerSolidEntity(e) ? undefined : base.topOnly,
    },
  ];
}

/**
 * Hammer "Wedge" / "Ramp" primitives (see hammer-shapes.ts makeHammerGeometry)
 * have an intrinsically sloped top face — rising from y=0 at the back edge to
 * y=height at the front edge — baked into the mesh itself, with ZERO entity
 * rotation required. `isTiltedRampSolid` only looks at e.rotation pitch/roll,
 * so a flat-placed Wedge/Ramp fell straight through to `entityToPad`'s single
 * flat AABB: the mesh looks sloped but the collision box was flat, so the
 * player's feet floated above (or clipped into) the visible slope depending
 * on where they stood. This fits the SAME slope the mesh actually has instead
 * of assuming rotation is the only way a solid can be tilted.
 */
function isWedgeRampPrimitive(e: EditorEntity): boolean {
  return isHammerSolidEntity(e) && (e.primitive === 'wedge' || e.primitive === 'ramp');
}

function wedgePrimitiveToSimPads(e: EditorEntity): SimPlatformBlueprint[] {
  const [ex, ey, ez] = e.position;
  const size = (e.collisionSize ?? [2, 1, 2]) as [number, number, number];
  const halfX = Math.max(0.15, (size[0] * Math.abs(e.scale[0])) / 2);
  const fullY = Math.max(0.12, size[1] * Math.abs(e.scale[1]));
  const halfZ = Math.max(0.15, (size[2] * Math.abs(e.scale[2])) / 2);
  const rotDeg = entityEulerDeg(e);
  const kind = solidPadKind(e);
  const origin: [number, number, number] = [ex, ey, ez];
  const span = halfZ * 2;

  // Mesh rises from local y=0 at z=-halfZ (back) to y=fullY at z=+halfZ
  // (front ridge). After a 180° Flip the slope points DOWN and the original
  // bottom is the walkable top — keeping only the slope plane made the
  // visible wedge a walk-through. Always fill the triangle; only emit the
  // analytic slope while that face is actually up.
  const slopeFacingUp =
    rotateLocalXYZ([0, fullY / 2, 0], rotDeg)[1] >= rotateLocalXYZ([0, 0, 0], rotDeg)[1];

  const n = Math.max(8, Math.min(24, Math.round(span / 0.28)));
  const volume: SimPlatformBlueprint[] = [];
  for (let i = 0; i < n; i++) {
    const t0 = i / n;
    const t1 = (i + 1) / n;
    const z0 = -halfZ + t0 * span;
    const z1 = -halfZ + t1 * span;
    const yHi = fullY * t1;
    if (yHi < 0.08) continue;
    const body: Array<[number, number, number]> = [];
    const walkPts: Array<[number, number, number]> = [];
    for (const sx of [-halfX, halfX] as const) {
      for (const sz of [z0, z1] as const) {
        body.push([sx, 0, sz], [sx, yHi, sz]);
        const slopeY = fullY * ((sz + halfZ) / span);
        walkPts.push(slopeFacingUp ? [sx, slopeY, sz] : [sx, 0, sz]);
      }
    }
    const box = orientedFootprint(origin, rotDeg, body);
    let walkTop = Infinity;
    for (const p of walkPts) {
      walkTop = Math.min(walkTop, ey + rotateLocalXYZ(p, rotDeg)[1]);
    }
    const pad = volumePadFromFootprint(box, kind, Math.min(box.maxY, walkTop));
    if (pad) volume.push(pad);
  }

  if (!slopeFacingUp) return volume;

  const [dx0, dy0, dz0] = rotateLocalXYZ([0, fullY / 2, 0], rotDeg);
  const [dx1, dy1, dz1] = rotateLocalXYZ([halfX, fullY / 2, 0], rotDeg);
  const [dx2, dy2, dz2] = rotateLocalXYZ([0, fullY, halfZ], rotDeg);
  const ax = dx1 - dx0, ay = dy1 - dy0, az = dz1 - dz0;
  const bx = dx2 - dx0, by = dy2 - dy0, bz = dz2 - dz0;
  const det = ax * bz - bx * az;
  const gThreeX = Math.abs(det) > 1e-6 ? (ay * bz - by * az) / det : 0;
  const gThreeZ = Math.abs(det) > 1e-6 ? (ax * by - bx * ay) / det : 0;

  // Footprint of the sloped face itself, turned with the object.
  const face = orientedFootprint(origin, rotDeg, [
    [-halfX, 0, -halfZ],
    [halfX, 0, -halfZ],
    [-halfX, fullY, halfZ],
    [halfX, fullY, halfZ],
  ]);

  const wedgeSlope: SimPlatformBlueprint = {
    x: face.x,
    y: face.y,
    z: ey + dy0,
    width: Math.max(0.1, face.width),
    depth: Math.max(0.1, face.depth),
    rotYaw: face.rotYaw,
    kind,
    topOnly: true,
    height: 0.3,
    ...slopeInPadFrame(gThreeZ, gThreeX, face.rotYaw),
  };
  return [wedgeSlope, ...capVolumeBelowSlope(volume, wedgeSlope)];
}

/**
 * Subdivide a tilted solid into N thin flat pads that follow its slope, the
 * same trick `stairEntityToSimPads` uses for named stair/ramp props — but
 * driven by the entity's ACTUAL rotation instead of requiring a specific
 * catalog model name, so any hand-tilted block works as a walkable ramp.
 */
export function rampEntityToSimPads(e: EditorEntity, _steps = 24): SimPlatformBlueprint[] {
  const [ex, ey, ez] = e.position;
  // `foot` is an unscaled local size, multiplied by e.scale exactly once
  // below — see the matching fix/comment in entityToPad above.
  const foot = resolveCatalogFootprint(e) ?? ([2, 2, 2] as [number, number, number]);
  const halfX = Math.max(0.15, (foot[0] * Math.abs(e.scale[0])) / 2);
  const halfY = Math.max(0.06, (foot[1] * Math.abs(e.scale[1])) / 2);
  const halfZ = Math.max(0.15, (foot[2] * Math.abs(e.scale[2])) / 2);
  const rotDeg = entityEulerDeg(e);
  const kind = solidPadKind(e);

  // Hammer solids are bottom-aligned — the entity's position/pivot IS the
  // box's bottom face (local y runs 0..fullY), not its center — see
  // makeHammerSolidObject in hammer-shapes.ts (mesh.position.y = size[1]*0.5
  // inside a group planted at ent.position) and the same convention already
  // used by entityToPad (`topZ = ty + sizeY` for Hammer). Using the
  // center-pivot assumption (top face at local y=+halfY) here for a
  // bottom-aligned mesh silently offset the fitted plane by halfY — a 45°
  // Hammer box built as a ramp got a collision surface floating/sunk by
  // roughly half its own thickness relative to what it visually looks like.
  // Catalog / custom-GLB props are bottom-planted too (plantLocalFeet in the
  // viewport shifts every loaded mesh so its AABB base sits at local y=0), so
  // they share this convention. Assuming a center pivot for them offset the
  // fitted slope by half the prop's thickness — floating or sunk.
  const bottomAligned = isHammerSolidEntity(e) || Boolean(e.model || e.customModelUrl);
  const yMin = bottomAligned ? 0 : -halfY;
  const yMax = bottomAligned ? 2 * halfY : halfY;
  // Which LOCAL face ends up facing up in world space depends on rotation —
  // it's only yMax for anything short of upside-down. The toolbar's 180°
  // Flip (or any hand rotation past vertical) inverts the box, so the local
  // point that used to be the top now rotates to point DOWN, while the
  // point that used to be the bottom is now the one facing up — i.e. the
  // face the player actually stands on after the flip. This used to always
  // fit the walkable plane to local yMax regardless, so a flipped ramp got
  // its collision surface fitted to the face that's now pointing away from
  // the player — wherever that ends up — while the real (now-topmost) face
  // the player sees and walks onto had no matching collision at all: solid
  // to the eye, walk-through in practice.
  const yMaxWorldY = rotateLocalXYZ([0, yMax, 0], rotDeg)[1];
  const yMinWorldY = rotateLocalXYZ([0, yMin, 0], rotDeg)[1];
  const topLocalY = yMaxWorldY >= yMinWorldY ? yMax : yMin;

  // A rigid box's top face stays perfectly flat no matter how it's rotated —
  // approximating it with N discrete flat shelves (the old approach) always
  // reads as walking up/down stairs no matter how thin the shelves get,
  // since the player's height still snaps between a finite set of levels.
  // Instead: fit the EXACT plane equation for the top face (3 points fully
  // determine a plane) and hand the server one continuous sloped surface —
  // mathematically zero stepping, not just less of it.
  const [dx0, dy0, dz0] = rotateLocalXYZ([0, topLocalY, 0], rotDeg);
  const [dx1, dy1, dz1] = rotateLocalXYZ([halfX, topLocalY, 0], rotDeg);
  const [dx2, dy2, dz2] = rotateLocalXYZ([0, topLocalY, halfZ], rotDeg);
  // Deltas from center, in world/three space.
  const ax = dx1 - dx0, ay = dy1 - dy0, az = dz1 - dz0;
  const bx = dx2 - dx0, by = dy2 - dy0, bz = dz2 - dz0;
  const det = ax * bz - bx * az;
  // dY/d(threeX) and dY/d(threeZ) solved from the 2x2 system; a near-zero
  // det means the "top" face is actually vertical (this block is really a
  // wall someone tilted almost 90°, not a walkable ramp) — treat as flat
  // rather than divide by ~0.
  const gThreeX = Math.abs(det) > 1e-6 ? (ay * bz - by * az) / det : 0;
  const gThreeZ = Math.abs(det) > 1e-6 ? (ax * by - bx * ay) / det : 0;
  // Footprint of the walkable face itself, turned with the object.
  const face = orientedFootprint([ex, ey, ez], rotDeg, [
    [-halfX, topLocalY, -halfZ],
    [halfX, topLocalY, -halfZ],
    [-halfX, topLocalY, halfZ],
    [halfX, topLocalY, halfZ],
  ]);
  const centerThreeY = ey + dy0;
  const alongZ = wrapDeltaDeg(rotDeg[0]) >= wrapDeltaDeg(rotDeg[2]);
  const volume = sliceBoxVolumePads(
    [ex, ey, ez],
    rotDeg,
    halfX,
    yMin,
    yMax,
    halfZ,
    topLocalY,
    alongZ,
    kind
  );

  const slopePad: SimPlatformBlueprint = {
    x: face.x,
    y: face.y,
    z: centerThreeY,
    width: Math.max(0.1, face.width),
    depth: Math.max(0.1, face.depth),
    rotYaw: face.rotYaw,
    kind,
    // Walkable slope stays topOnly so resolveSolids doesn't treat the
    // sloped AABB as a vertical wall. Volume slices below fill the mesh
    // so a thick tilted solid isn't a walk-through.
    topOnly: true,
    height: 0.3,
    ...slopeInPadFrame(gThreeZ, gThreeX, face.rotYaw),
  };
  return [slopePad, ...capVolumeBelowSlope(volume, slopePad)];
}

/**
 * Baked Subtract/Union result — pads are pre-computed local boxes (see
 * `EditorEntity.csgPads`), not re-derived from the mesh at runtime (this
 * project has no general triangle-mesh collision solver).
 */
function localPadsToSimPads(e: EditorEntity, allPads: CsgLocalPad[]): SimPlatformBlueprint[] {
  if (!allPads.length) return [];
  const [ex, ey, ez] = e.position;
  const rotDeg = entityEulerDeg(e);
  const baseYaw = (rotDeg[1] * Math.PI) / 180;
  const sx = Math.abs(e.scale[0]);
  const sy = Math.abs(e.scale[1]);
  const sz = Math.abs(e.scale[2]);
  const traits = Object.fromEntries(
    Object.entries(inheritedPadTraits(e)).filter(([, v]) => v !== undefined)
  ) as ReturnType<typeof inheritedPadTraits>;
  const yawOnly = pitchRollNearZero(rotDeg);
  const cos = Math.cos(baseYaw);
  const sin = Math.sin(baseYaw);
  const SEAM_SKIN = solidPadKind(e) === 'solid' ? COLLISION_SEAM_SKIN : 0;
  // Baked slopes (mesh-ramps.ts) only make sense on a model that stays upright; a tilted one keeps its boxes.
  const ramps = yawOnly ? allPads.filter(isRampPad) : [];
  const boxes0 = allPads.filter((p) => !isRampPad(p));
  const pads = ramps.length ? clipBoxesUnderRamps(boxes0, ramps) : boxes0;
  const sxz = (sx + sz) / 2;
  const rampPads: SimPlatformBlueprint[] = ramps.map((p) => {
    const wx = ex + (p.cx * sx * cos + p.cz * sz * sin);
    const wz = ez + (-p.cx * sx * sin + p.cz * sz * cos);
    const hy = (p.hy * sy);
    return {
      x: wz,
      y: wx,
      z: ey + p.cy * sy + hy,
      width: p.hz * sxz * 2,
      depth: p.hx * sxz * 2,
      height: hy * 2,
      topOnly: true,
      slopeGradX: ((p.slopeGradX ?? 0) * sy) / sxz,
      slopeGradY: 0,
      ...traits,
      rotYaw: baseYaw + (p.yaw ?? 0),
      entityId: e.id,
    };
  });
  const boxPads = pads.map((p) => {
    const lcx = p.cx * sx;
    const lcy = p.cy * sy;
    const lcz = p.cz * sz;
    const hx0 = Math.max(0.01, p.hx * sx);
    const hy = Math.max(0.005, p.hy * sy);
    const hz0 = Math.max(0.01, p.hz * sz);
    if (yawOnly) {
      const wx = ex + (lcx * cos + lcz * sin);
      const wz = ez + (-lcx * sin + lcz * cos);
      const wy = ey + lcy;
      // Exactly-touching boxes need a hair of overlap. Added here so pads
      // cached on old saved maps get it too.
      const hx = hx0 + SEAM_SKIN;
      const hz = hz0 + SEAM_SKIN;
      // resolveSolids keys off an explicit topOnly flag instead of height —
      // these baked pads never set it (a baked box is always a real
      // full-volume solid). Keep the real measured half-height, with a tiny
      // floor for degenerate zero-thickness voxels.
      return {
        x: wz,
        y: wx,
        z: wy + hy,
        width: hz * 2,
        depth: hx * 2,
        height: hy * 2,
        ...traits,
        rotYaw: baseYaw + (p.yaw ?? 0),
        entityId: e.id,
      };
    }
    // Pitch/roll (Flip, stand-up) must rotate the baked boxes with the mesh.
    // Yaw-only boxes can't lean, so take the tightest upright box around the
    // 8 corners — still a full-volume solid, never a walk-through slab.
    const padYaw = p.yaw ?? 0;
    const pc = Math.cos(padYaw);
    const ps = Math.sin(padYaw);
    const corners: Array<[number, number, number]> = [];
    for (const dx of [-hx0, hx0]) {
      for (const dy of [-hy, hy]) {
        for (const dz of [-hz0, hz0]) {
          const rx = dx * pc + dz * ps;
          const rz = -dx * ps + dz * pc;
          corners.push([lcx + rx, lcy + dy, lcz + rz]);
        }
      }
    }
    const box = orientedFootprint([ex, ey, ez], rotDeg, corners);
    return {
      x: box.x,
      y: box.y,
      z: box.maxY,
      width: Math.max(0.02, box.width) + SEAM_SKIN * 2,
      depth: Math.max(0.02, box.depth) + SEAM_SKIN * 2,
      height: Math.max(0.01, box.maxY - box.minY),
      rotYaw: box.rotYaw,
      ...traits,
      entityId: e.id,
    };
  });
  return [...boxPads, ...rampPads];
}

function hammerEntityShapePads(e: EditorEntity): CsgLocalPad[] | undefined {
  if (!isHammerSolidEntity(e) || !isHammerPrimitive(e.primitive)) return undefined;
  const size = resolveCatalogFootprint(e) ?? defaultSizeForHammer(e.primitive);
  return hammerShapeCollisionPads(e.primitive, [size[0], size[1], size[2]]);
}

/** What a multi-box collider must keep from the single-box pad it replaces. */
function inheritedPadTraits(e: EditorEntity) {
  const pad = entityToPad(e);
  return {
    kind: pad.kind,
    boost: pad.boost,
    conveyorSpeed: pad.conveyorSpeed,
    conveyorDirX: pad.conveyorDirX,
    conveyorDirY: pad.conveyorDirY,
    motionPeriodMs: pad.motionPeriodMs,
    motionPhaseMs: pad.motionPhaseMs,
    motionAmpX: pad.motionAmpX,
    motionAmpY: pad.motionAmpY,
    motionAmpZ: pad.motionAmpZ,
  };
}

function entityToCollisionPads(e: EditorEntity): SimPlatformBlueprint[] {
  // Spawn cones / action gizmos must never produce collision. Checkpoints
  // are the exception: they stay invisible in overlay but export a thin
  // top-only pad so Deathrun / Play Test can save a respawn.
  if (isInvisibleMarkerKind(e.kind) && e.kind !== 'checkpoint') return [];
  if (resolveCollideMaterial(e) === 'walkthrough') return [];
  if (e.csgOp && e.csgPads) return localPadsToSimPads(e, e.csgPads);
  // Round, pointed and hollow Hammer shapes are fitted here from the shape
  // itself, so maps saved before a shape had its own collider get it too.
  const shapePads = hammerEntityShapePads(e);
  if (shapePads) return localPadsToSimPads(e, shapePads);
  // "Bake mesh collision" result on a catalog prop (see mesh-voxelize.ts) —
  // a voxel-approximated multi-box fit to the real mesh, so a concave/hollow
  // shape (an arch, a doorway opening) doesn't collide as its full bounding
  // box. Low sample resolution combined with a heavily non-uniform-scaled
  // instance can leave real gaps in the approximation (see VOXEL_RESOLUTION
  // in mesh-voxelize.ts) — that's fixed at the source (higher resolution, plus
  // a VOXELIZER_VERSION bump that makes every cached bake stale so Play Test
  // re-fits it, see bakeAllSolidMeshCollision in map-editor.tsx), not by
  // discarding the approximation here.
  if (e.meshCollisionPads?.length) return localPadsToSimPads(e, e.meshCollisionPads);
  const model = e.model ?? '';
  if (model.includes('ramp') && !model.includes('stair')) {
    // A smooth ramp mesh needs a smooth surface: stepped treads made running up
    // it bob like a staircase (each tread = a small up/down hop).
    return [rampModelToSlopePad(e)];
  }
  if (model.includes('stair')) {
    return stairEntityToSimPads(e, 14);
  }
  if (isWedgeRampPrimitive(e)) {
    return wedgePrimitiveToSimPads(e);
  }
  if (isTiltedRampSolid(e)) {
    return rampEntityToSimPads(e, 24);
  }
  if (!pitchRollNearZero(entityEulerDeg(e))) {
    return rotatedSolidToSimPads(e);
  }
  return [entityToPad(e)];
}

export function mapDocToSimPlatforms(doc: MapDocument): SimPlatformBlueprint[] {
  const explicit = doc.entities.filter(entityExportsAsPlatform);
  let source = explicit;
  if (source.length === 0) {
    source = doc.entities.filter(
      (e) =>
        e.visible !== false &&
        // Never let spawn cones / checkpoints / other invisible gizmo
        // markers become solid collision through this loose fallback path
        // — entityExportsAsPlatform already excludes them explicitly, but
        // this heuristic (for legacy maps with no authored platforms) was
        // never checking it, so a map with only a Start marker and no real
        // floor placed yet would make the spawn cone itself solid.
        !isInvisibleMarkerKind(e.kind) &&
        e.kind !== 'light' &&
        !!e.model &&
        // Door respects its own Material choice like everywhere else now —
        // it used to be force-excluded here too, compounding the same bug
        // fixed in entityExportsAsPlatform (Solid dropdown doing nothing).
        resolveCollideMaterial(e) !== 'walkthrough' &&
        !e.model.startsWith('wall') &&
        !e.model.startsWith('column') &&
        !e.model.startsWith('pipe') &&
        !e.model.startsWith('figurine') &&
        !e.model.startsWith('button')
    );
  }

  const runner =
    doc.entities.find((e) => e.kind === 'start') ??
    doc.entities.find((e) => e.kind === 'spawn_runner') ??
    doc.entities.find((e) => e.kind === 'player');
  const doorControlledIds = collectActivatorControlledDoorIds(doc);
  const pads = source.flatMap((e) => {
    let basePads = entityToCollisionPads(e);
    if (e.kind === 'door' && doorControlledIds.has(e.id)) {
      basePads = basePads.map((p) => ({ ...p, doorControlled: true }));
    }
    if (e.solidFx?.enabled) {
      const fx = ensureSolidFx(e.solidFx);
      const vol = entityFxVolume(e);
      basePads = basePads.map((p) => ({
        ...p,
        fx,
        entityId: p.entityId || e.id,
        fxVol: {
          ox: vol.x - p.x,
          oy: vol.y - p.y,
          oz: vol.z - p.z,
          width: vol.width,
          depth: vol.depth,
          height: vol.height,
        },
      }));
    } else {
      basePads = basePads.map((p) => (p.entityId ? p : { ...p, entityId: e.id }));
    }
    if (e.reactive?.enabled) {
      const reactive = ensureReactive(e.reactive);
      basePads = basePads.map((p) => ({ ...p, reactive, entityId: p.entityId || e.id }));
    }
    return basePads;
  });

  if (pads.length === 0 && runner) {
    const [tx, ty, tz] = runner.position;
    pads.push({ x: tz, y: tx, z: ty, width: 6, depth: 6, kind: 'solid' });
  }

  return pads;
}

/** Legacy "Bake stairs → solid steps" props — remove from maps; collision is automatic now. */
export function isLegacyBakedStairPad(e: EditorEntity): boolean {
  return (
    e.kind === 'prop' &&
    (e.model === 'floor-square' || !e.model) &&
    / Step \d+$/i.test(e.name) &&
    Math.abs(e.scale[1]) <= 0.3
  );
}

export function stripLegacyBakedStairPads(doc: MapDocument): MapDocument {
  const entities = doc.entities.filter((e) => !isLegacyBakedStairPad(e));
  if (entities.length === doc.entities.length) return doc;
  return { ...doc, entities };
}

export function mapDocToSimHazards(doc: MapDocument): SimHazardBlueprint[] {
  // Traps wired to a button or action wait for it instead of firing on a timer.
  const activators = doc.entities.filter((e) => e.kind === 'button' || e.kind === 'action');
  const activatorIds = new Set(activators.map((e) => e.id));
  const driven = new Set(activators.flatMap((e) => e.animation?.activatesEntityIds ?? []));
  for (const e of doc.entities) {
    if (activatorIds.has(e.animation?.listenToEntityId ?? '')) driven.add(e.id);
  }
  return doc.entities
    .filter((e) => {
      if (e.visible === false) return false;
      if (e.kind === 'spinner') return ensureSpinHazard(e).enabled !== false;
      const hz = ensureHazard(e);
      return e.kind === 'hazard' || e.kind === 'trap' || hz.enabled;
    })
    .map((e) => {
      if (e.kind === 'spinner') {
        const spin = ensureSpinHazard(e);
        const [tx, ty, tz] = e.position;
        const [sw, sh, sd] = spin.size;
        // Sim x runs along editor z, so the piece's depth is its width there.
        let width = Math.max(0.4, sd * Math.abs(e.scale[2]));
        let depth = Math.max(0.4, sw * Math.abs(e.scale[0]));
        let height = Math.max(0.4, sh * Math.abs(e.scale[1]));
        // Sweep AABB of the spin plane so a rotating bar still hits at every angle.
        if (spin.axis === 'x') {
          const r = Math.max(width, height);
          width = r;
          height = r;
        } else if (spin.axis === 'z') {
          const r = Math.max(depth, height);
          depth = r;
          height = r;
        } else {
          const r = Math.max(width, depth);
          width = r;
          depth = r;
        }
        if (spin.axis !== 'y') {
          // Hazards have no turn of their own: take the upright box round the turned saw.
          const yaw = ((e.rotation?.[1] ?? 0) * Math.PI) / 180;
          const [c, s] = [Math.abs(Math.cos(yaw)), Math.abs(Math.sin(yaw))];
          [width, depth] = [width * c + depth * s, width * s + depth * c];
        }
        return {
          id: e.id,
          kind: 'saw' as const,
          x: tz,
          y: tx,
          z: ty,
          width,
          depth,
          height,
          damage: spin.instantKill ? 9999 : Math.max(1, spin.damage),
          intervalMs: Math.max(100, spin.intervalMs),
          activeMs: 999999,
          alwaysActive: true,
          buttonControlled: false,
          instantKill: !!spin.instantKill,
          spinSpeed: spin.speed,
          spinAxis: spin.axis,
        };
      }
      const hz = ensureHazard(e);
      const [tx, ty, tz] = e.position;
      const { width, depth, height } = entitySimAabb(e);
      const authored = hz.mode ?? (e.kind === 'trap' ? 'timed' : 'always');
      const mode = authored === 'timed' && driven.has(e.id) ? 'button' : authored;
      return {
        id: e.id,
        kind: hz.obstacleKind ?? (e.kind === 'trap' ? 'spike' : 'damage'),
        x: tz,
        y: tx,
        z: ty,
        width,
        depth,
        height,
        damage: hz.instantKill ? 9999 : Math.max(1, hz.damage),
        intervalMs: Math.max(100, hz.intervalMs),
        activeMs: Math.max(100, hz.activeMs ?? (mode === 'timed' ? 900 : 1500)),
        alwaysActive: mode === 'always',
        buttonControlled: mode === 'button',
        instantKill: hz.instantKill,
      };
    });
}

export type MapPluginEntitySim = {
  id: string;
  pluginScript: string;
  x: number;
  y: number;
  z: number;
  hx: number;
  hy: number;
  hz: number;
};

/** Entities with a plugin script, already converted to sim-space AABBs. */
export function mapDocPluginEntities(doc: MapDocument): MapPluginEntitySim[] {
  return doc.entities
    .filter((e) => e.visible !== false && Boolean(e.pluginScript))
    .map((e) => {
      const [tx, ty, tz] = e.position;
      const { width, depth, height } = entitySimAabb(e, { width: 0.8, depth: 0.8, height: 0.8 });
      return {
        id: e.id,
        pluginScript: String(e.pluginScript),
        x: tz,
        y: tx,
        z: ty,
        hx: width / 2,
        hy: depth / 2,
        hz: height / 2,
      };
    });
}

export function mapDocToSimFinishes(doc: MapDocument): SimFinishBlueprint[] {
  return doc.entities
    .filter((e) => e.visible !== false && e.kind === 'finish')
    .map((e) => {
      const [tx, ty, tz] = e.position;
      const { width, depth, height } = entitySimAabb(e, { width: 1.4, depth: 1.4, height: 1.6 });
      return {
        id: e.id,
        x: tz,
        y: tx,
        z: ty,
        width,
        depth,
        height,
      };
    });
}

/**
 * Ids an activator (Button or Action) triggers: explicit `activatesEntityIds`
 * plus reverse `listenToEntityId` wiring (any entity listening to this one).
 */
function resolveActivatorTargetIds(doc: MapDocument, activator: EditorEntity): string[] {
  const targets = activator.animation?.activatesEntityIds ?? [];
  const listeners = doc.entities
    .filter((o) => o.animation?.listenToEntityId === activator.id)
    .map((o) => o.id);
  return Array.from(new Set([...targets, ...listeners]));
}

/** Ids of Door entities wired to (at least) one Button or Action — see mapDocToSimPlatforms. */
function collectActivatorControlledDoorIds(doc: MapDocument): Set<string> {
  const ids = new Set<string>();
  for (const e of doc.entities) {
    if (e.kind !== 'button' && e.kind !== 'action') continue;
    for (const id of resolveActivatorTargetIds(doc, e)) ids.add(id);
  }
  const doorIds = new Set(doc.entities.filter((e) => e.kind === 'door').map((e) => e.id));
  for (const id of Array.from(ids)) {
    if (!doorIds.has(id)) ids.delete(id);
  }
  return ids;
}

/**
 * How long a button / action keeps its targets armed.
 *
 * Every room resolves this as `zone.holdMs > 0 ? zone.holdMs : obs.activeMs`,
 * so hardcoding a non-zero holdMs here made the authored per-trap "stays ON"
 * duration (`hazard.activeMs`) unreachable — the trap editor's Active ms field
 * did nothing for button-wired traps. Prefer the authored value, and fall back
 * to the previous constant when no target has one so unauthored maps behave
 * exactly as before. The longest target wins, since one value covers them all
 * and a shorter hold would cut the slower trap short.
 */
function resolveActivatorHoldMs(
  doc: MapDocument,
  targetIds: string[],
  fallbackMs: number
): number {
  let authored = 0;
  for (const id of targetIds) {
    const target = doc.entities.find((e) => e.id === id);
    const activeMs = target?.hazard?.activeMs;
    if (typeof activeMs === 'number' && activeMs > 0) authored = Math.max(authored, activeMs);
  }
  return authored > 0 ? authored : fallbackMs;
}

/** Default cooldown between presses when the author left the field blank. */
const BUTTON_PRESS_COOLDOWN_MS = 600;
const ACTION_TRIGGER_COOLDOWN_MS = 500;
const BUTTON_DEFAULT_HOLD_MS = 2500;
const ACTION_DEFAULT_HOLD_MS = 2000;

export function mapDocToSimButtons(doc: MapDocument): SimButtonBlueprint[] {
  return doc.entities
    .filter((e) => e.visible !== false && e.kind === 'button')
    .map((e) => {
      const anim = e.animation;
      const [tx, ty, tz] = e.position;
      const activatesObstacleIds = resolveActivatorTargetIds(doc, e);
      return {
        id: e.id,
        x: tz,
        y: tx,
        z: ty,
        radius: Math.max(1.2, anim?.radius ?? 2.5),
        activatesObstacleIds,
        holdMs: resolveActivatorHoldMs(doc, activatesObstacleIds, BUTTON_DEFAULT_HOLD_MS),
        cooldownMs: Math.max(200, anim?.cooldownMs ?? BUTTON_PRESS_COOLDOWN_MS),
      };
    })
    .filter((b) => b.activatesObstacleIds.length > 0);
}

export interface SimActionBlueprint {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  /** proximity = auto on enter; interact = Use/E; collide = touch */
  trigger: 'proximity' | 'interact' | 'collide' | 'always';
  activatesObstacleIds: string[];
  holdMs: number;
  cooldownMs: number;
}

/** Invisible Action markers — fire signals / arm traps like buttons. */
export function mapDocToSimActions(doc: MapDocument): SimActionBlueprint[] {
  return doc.entities
    .filter((e) => e.visible !== false && e.kind === 'action')
    .map((e) => {
      const anim = e.animation;
      const [tx, ty, tz] = e.position;
      const activatesObstacleIds = resolveActivatorTargetIds(doc, e);
      const raw = anim?.trigger;
      const trigger: SimActionBlueprint['trigger'] =
        raw === 'interact' || raw === 'collide' || raw === 'always' || raw === 'proximity'
          ? raw
          : 'proximity';
      return {
        id: e.id,
        x: tz,
        y: tx,
        z: ty,
        radius: Math.max(1.0, anim?.radius ?? 2.0),
        trigger,
        activatesObstacleIds,
        holdMs: resolveActivatorHoldMs(doc, activatesObstacleIds, ACTION_DEFAULT_HOLD_MS),
        cooldownMs: Math.max(200, anim?.cooldownMs ?? ACTION_TRIGGER_COOLDOWN_MS),
      };
    })
    .filter((a) => a.activatesObstacleIds.length > 0 || a.trigger === 'always');
}

export function mapDocToSimTeleports(doc: MapDocument): SimTeleportBlueprint[] {
  const byId = new Map(doc.entities.map((e) => [e.id, e]));
  return doc.entities
    .filter((e) => e.visible !== false && e.teleport?.enabled && e.teleport.targetEntityId)
    .map((e) => {
      const target = byId.get(e.teleport!.targetEntityId!);
      if (!target) return null;
      const [tx, ty, tz] = e.position;
      const [ox, oy, oz] = target.position;
      const { width, depth, height } = entitySimAabb(e, { width: 1.2, depth: 1.2, height: 1.4 });
      return {
        id: e.id,
        x: tz,
        y: tx,
        z: ty,
        width,
        depth,
        height,
        targetX: oz,
        targetY: ox,
        targetZ: oy + 0.05,
        cooldownMs: Math.max(200, e.teleport?.cooldownMs ?? 800),
      };
    })
    .filter((t): t is SimTeleportBlueprint => !!t);
}

export function mapDocToWorldBounds(
  doc: MapDocument,
  platforms: SimPlatformBlueprint[],
  finishes: SimFinishBlueprint[]
): SimWorldBounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const expand = (x: number, y: number, halfW: number, halfD: number) => {
    minX = Math.min(minX, x - halfW);
    maxX = Math.max(maxX, x + halfW);
    minY = Math.min(minY, y - halfD);
    maxY = Math.max(maxY, y + halfD);
  };

  for (const p of platforms) expand(p.x, p.y, p.width / 2 + 2, p.depth / 2 + 2);
  for (const f of finishes) expand(f.x, f.y, f.width / 2 + 2, f.depth / 2 + 2);

  const spawns = mapDocSpawnPoints(doc);
  for (const s of [spawns.runner, spawns.trapper]) {
    if (s) expand(s.x, s.y, 3, 3);
  }

  if (!Number.isFinite(minX)) {
    return { minX: 0, maxX: 48, minY: 0, maxY: 10 };
  }

  const pad = 2.5;
  return {
    minX: minX - pad,
    maxX: maxX + pad,
    minY: minY - pad,
    maxY: maxY + pad,
  };
}

export function mapDocSpawnPoints(doc: MapDocument) {
  const runner =
    doc.entities.find((e) => e.kind === 'start') ??
    doc.entities.find((e) => e.kind === 'spawn_runner') ??
    // Team maps place no Start; the first team base beats dropping into the middle of the map.
    doc.entities.find((e) => e.kind === 'spawn_team_a') ??
    doc.entities.find((e) => e.kind === 'player');
  const trapper = doc.entities.find((e) => e.kind === 'spawn_trapper');
  const teamA = doc.entities.find((e) => e.kind === 'spawn_team_a');
  const teamB = doc.entities.find((e) => e.kind === 'spawn_team_b');
  const toSim = (e?: EditorEntity) =>
    e ? { x: e.position[2], y: e.position[0], z: e.position[1] } : null;
  return {
    runner: toSim(runner),
    trapper: toSim(trapper),
    teamA: toSim(teamA),
    teamB: toSim(teamB),
  };
}

/**
 * Play Test needs a spawn point. If the creator never placed Start, invent an
 * ephemeral one on the first solid floor (or origin) — never requires the author
 * to place a spawn prop by hand.
 */
export function prepareDocForPlayTest(doc: MapDocument): {
  doc: MapDocument;
  autoStart: boolean;
} {
  const hasStart = doc.entities.some(
    (e) =>
      e.visible !== false &&
      (e.kind === 'start' || e.kind === 'spawn_runner' || e.kind.startsWith('spawn_team_'))
  );
  if (hasStart) return { doc, autoStart: false };

  const player = doc.entities.find((e) => e.kind === 'player' && e.visible !== false);

  const floor =
    doc.entities.find(
      (e) =>
        e.visible !== false &&
        entityExportsAsPlatform(e) &&
        (e.model?.includes('floor') || e.model?.startsWith('platform') || e.solid === true)
    ) ?? doc.entities.find((e) => e.visible !== false && entityExportsAsPlatform(e));

  const layerId =
    doc.layers.find((l) => /spawn/i.test(l.name))?.id ??
    doc.layers[doc.layers.length - 1]?.id ??
    doc.layers[0]?.id ??
    'layer_0';

  let position: [number, number, number] = [0, 0.5, 0];
  if (player) {
    position = [player.position[0], player.position[1], player.position[2]];
  } else if (floor) {
    const foot = resolveCatalogFootprint(floor) ?? ([1, 0.2, 1] as [number, number, number]);
    // Props are bottom-planted: position.y IS the underside, so the stand
    // surface is position.y + full height (not half). +0.05 = small drop-in.
    const top = floor.position[1] + foot[1] * Math.abs(floor.scale[1]) + 0.05;
    position = [floor.position[0], top, floor.position[2]];
  }

  const start: EditorEntity = {
    id: generateId(),
    name: 'Start (auto)',
    kind: 'start',
    layerId,
    position,
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    color: '#22c55e',
  };

  return {
    doc: { ...doc, entities: [...doc.entities, start] },
    autoStart: true,
  };
}

/** All player / runner start positions (Deathrun capped by modeSettings.maxRunners). */
export function mapDocPlayerSpawns(doc: MapDocument): { x: number; y: number; z: number }[] {
  const mode = normalizeKilrunMode(doc.gameMode);
  const max =
    mode === 'deathrun'
      ? ensureDeathrunSettings(doc).maxRunners
      : mode === 'horde'
        ? 4
        : 16;
  const starts = doc.entities.filter(
    (e) =>
      e.visible !== false &&
      (e.kind === 'start' || e.kind === 'spawn_runner' || e.kind === 'player')
  );
  if (!starts.length) {
    const fallback = mapDocSpawnPoints(doc).runner;
    return fallback ? [fallback] : [];
  }
  return starts.slice(0, Math.max(1, max)).map((e) => ({
    x: e.position[2],
    y: e.position[0],
    z: e.position[1],
  }));
}

export function mapDocMonsterSpawns(doc: MapDocument) {
  return doc.entities
    .filter((e) => e.visible !== false && e.kind === 'spawn_monster')
    .map((e) => {
      const ms = e.monsterSpawn;
      return {
        id: e.id,
        x: e.position[2],
        y: e.position[0],
        z: e.position[1],
        monsterType: ms?.monsterType ?? ('basic' as const),
        displayName: ms?.displayName,
        modelUrl: ms?.modelUrl || e.customModelUrl,
        modelId: ms?.modelId || e.model,
        level: ms?.level ?? 1,
        hp: ms?.hp ?? 0,
        damage: ms?.damage ?? 0,
        speed: ms?.speed ?? 0,
        radius: ms?.radius ?? 0,
        size: ms?.size ?? 0,
        waveMin: ms?.waveMin ?? 1,
        waveMax: ms?.waveMax ?? 0,
        countPerWave: ms?.countPerWave ?? 2,
        spawnIntervalSec: ms?.spawnIntervalSec ?? 1.5,
      };
    });
}

/**
 * Per-wave difficulty overrides — a Wave Anchor placed in the editor targets
 * one wave number and scales that wave's monster count/stats on top of the
 * mode-wide difficultyScale. (Wave gating itself still comes from each
 * spawn_monster's own waveMin/waveMax — anchors are a difficulty dial, not a
 * spatial zone.)
 */
export function mapDocWaveAnchors(doc: MapDocument): { waveNumber: number; difficultyMultiplier: number }[] {
  return doc.entities
    .filter((e) => e.visible !== false && e.kind === 'wave_anchor')
    .map((e) => {
      const wa = ensureWaveAnchor(e);
      return {
        waveNumber: Math.max(1, Math.round(wa.waveNumber)),
        difficultyMultiplier: Math.max(0.1, wa.difficultyMultiplier),
      };
    });
}

/** Trigger zones in sim space: three (x, y, z) maps to sim (x = z, y = x, z = y); width runs along sim x. */
export function mapDocTriggerZones(doc: MapDocument): Record<string, unknown>[] {
  return doc.entities
    .filter((e) => e.visible !== false && e.kind === 'trigger_zone')
    .slice(0, 64)
    .map((e) => {
      const z = ensureTriggerZone(e);
      return {
        id: e.id, x: e.position[2], y: e.position[0], z: e.position[1],
        width: z.depth, depth: z.width, height: z.height,
        effect: z.effect, amount: z.amount, intervalMs: z.intervalMs, durationMs: z.durationMs, text: z.text, team: z.team,
      };
    });
}

/** Capture the Flag flags in sim space; the position is the team's home base. */
export function mapDocCtfFlags(doc: MapDocument): Array<{ id: string; team: 'team_a' | 'team_b'; x: number; y: number; z: number }> {
  return doc.entities
    .filter((e) => e.visible !== false && e.kind === 'ctf_flag')
    .map((e) => ({ id: e.id, team: ensureCtfFlag(e).team, x: e.position[2], y: e.position[0], z: e.position[1] }));
}

/** King of the Hill zones, in sim space (x forward, y lateral, z height). */
export function mapDocControlPoints(doc: MapDocument): Array<{
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  captureSec: number;
  pointsPerSec: number;
}> {
  return doc.entities
    .filter((e) => e.visible !== false && e.kind === 'control_point')
    .map((e) => {
      const cp = ensureControlPoint(e);
      return { id: e.id, x: e.position[2], y: e.position[0], z: e.position[1], radius: cp.radius, captureSec: cp.captureSec, pointsPerSec: cp.pointsPerSec };
    });
}

/** Competitive push-block payloads (rail + block pairs). */
export function mapDocPushPayloads(doc: MapDocument): SimPushPayloadBlueprint[] {
  const rails = doc.entities.filter((e) => e.visible !== false && e.kind === 'push_rail');
  const blocks = doc.entities.filter((e) => e.visible !== false && e.kind === 'push_block');
  const out: SimPushPayloadBlueprint[] = [];
  for (const block of blocks) {
    const pb = ensurePushBlock(block);
    const rail =
      (pb.railEntityId && rails.find((r) => r.id === pb.railEntityId)) ||
      rails.find((r) => {
        const dx = r.position[0] - block.position[0];
        const dz = r.position[2] - block.position[2];
        return Math.hypot(dx, dz) < ensurePushRail(r).length * 0.6;
      }) ||
      rails[0];
    if (!rail) continue;
    const pr = ensurePushRail(rail);
    const yaw = ((rail.rotation?.[1] ?? 0) * Math.PI) / 180;
    out.push({
      railId: rail.id,
      blockId: block.id,
      x: rail.position[2],
      y: rail.position[0],
      z: rail.position[1],
      yaw,
      length: pr.length,
      width: pr.width,
      t: pr.startT,
      pushStrength: pb.pushStrength,
      pushRadius: pb.pushRadius,
      winEpsilon: pb.winEpsilon,
      blockModelUrl: pb.modelUrl || block.customModelUrl,
      blockModelId: pb.modelId || block.model,
    });
  }
  return out;
}

export function mapDocTeamSpawns(doc: MapDocument) {
  const toSim = (e: EditorEntity) => ({
    x: e.position[2],
    y: e.position[0],
    z: e.position[1],
  });
  return {
    teamA: doc.entities
      .filter((e) => e.visible !== false && e.kind === 'spawn_team_a')
      .map(toSim),
    teamB: doc.entities
      .filter((e) => e.visible !== false && e.kind === 'spawn_team_b')
      .map(toSim),
    teamC: doc.entities
      .filter((e) => e.visible !== false && e.kind === 'spawn_team_c')
      .map(toSim),
  };
}

function padZoneFromEntity(
  e: EditorEntity,
  extra: Record<string, number | undefined> = {}
) {
  const { width, depth, height } = entitySimAabb(e, { width: 1.2, depth: 1.2, height: 1.2 });
  return {
    id: e.id,
    x: e.position[2],
    y: e.position[0],
    z: e.position[1],
    width,
    depth,
    height,
    ...extra,
  };
}

export function mapDocHealthFloors(doc: MapDocument) {
  return doc.entities
    .filter((e) => e.visible !== false && e.kind === 'health_floor')
    .map((e) =>
      padZoneFromEntity(e, {
        healPerTick: e.healthFloor?.healPerTick ?? 8,
        intervalMs: e.healthFloor?.intervalMs ?? 500,
        maxHealPercent: e.healthFloor?.maxHealPercent ?? 100,
      })
    );
}

export function mapDocRedZones(doc: MapDocument) {
  return doc.entities
    .filter((e) => e.visible !== false && e.kind === 'red_zone')
    .map((e) =>
      padZoneFromEntity(e, {
        // Matches the hazard/obstacle convention above: instant kill is carried
        // as a flag AND a lethal damage value, so a server that only reads
        // `damagePerTick` still kills.
        damagePerTick: e.redZone?.instantKill ? 9999 : e.redZone?.damagePerTick ?? 15,
        intervalMs: e.redZone?.intervalMs ?? 500,
        instantKill: e.redZone?.instantKill ? 1 : 0,
      })
    );
}

export function mapDocRevivePads(doc: MapDocument) {
  return doc.entities
    .filter((e) => e.visible !== false && e.kind === 'revive_pad')
    .map((e) =>
      padZoneFromEntity(e, {
        reviveTimeMs: e.revive?.reviveTimeMs ?? 4000,
        capacity: e.revive?.capacity ?? 1,
      })
    );
}
