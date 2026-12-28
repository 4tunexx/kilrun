/**
 * Building blocks for the training-course templates (training-maps.ts).
 * Editor space: x lateral, y up, z forward. A solid's position is its bottom
 * centre and its size is the full [width, height, depth] in metres.
 */
import { ensureReactive, type ReactiveConfig, type ReactiveKind } from '@shared/reactive-material';
import {
  createEmptyMap,
  DEFAULT_ENVIRONMENT,
  defaultAnimation,
  ensureEnvironment,
  HAMMER_SOLID_MODEL,
  type EditorEntity,
  type EditorLayer,
  type MapArea,
  type MapDocument,
  type MapEnvironment,
} from '../map-document';
import { trialStyle } from './trial-style';
import type { KilrunMode } from '@/lib/game-modes';

export type Tex = 'white' | 'grey' | 'dark' | 'hazard' | 'brick';

/** The one accent colour of the set; amber and violet only ever tell teams apart. */
export const ACCENT = '#7699ad';
export const AMBER = '#b08653';
export const VIOLET = '#8c8799';
export const DANGER = '#9e4245';

/** Yaw that turns a piece's long side across the line to (tx, tz), so it faces that point. */
export const facing = (x: number, z: number, tx = 0, tz = 0) => Math.round((Math.atan2(x - tx, z - tz) * 180) / Math.PI);

/** A local offset (right, forward) turned by `yaw` degrees about (cx, cz). */
export const turned = (cx: number, cz: number, yaw: number, x: number, z: number): [number, number] => {
  const a = (yaw * Math.PI) / 180;
  return [cx + x * Math.cos(a) + z * Math.sin(a), cz - x * Math.sin(a) + z * Math.cos(a)];
};
export type Vec3 = [number, number, number];

export const skyTexture = (name: 'moonlit' | 'blood-moon' | 'clear-day' | 'sunset' | 'void-blue' | 'void-red' | 'void-teal' | 'void-violet' | 'void-amber') => `/game/textures/sky/${name}.png`;

/** Low-poly props of the trial maps (scripts/make-trial-props.mjs), with their sizes in metres. */
export const PROPS = {
  'container-small': [2.19, 2.13, 2.09],
  'container-long': [4.36, 2.13, 2.09],
  'container-big': [8.72, 4.26, 4.18],
  'barrier-concrete': [2.62, 1.61, 1.2],
  'barrier-traffic': [2.14, 1.71, 1.26],
  drum: [1.1, 1.7, 1.1],
  tyre: [3, 0.96, 3],
  pallet: [1.79, 0.28, 2.43],
  crate: [1, 1, 1],
  'water-tower': [12.84, 27.43, 12.84],
  sandbags: [1.15, 2.07, 6.45],
  'weapon-crate-long': [1.02, 0.39, 0.71],
  rack: [1.4, 3.2, 0.9],
  beacon: [0.7, 1.3, 0.7],
  spikes: [2, 0.95, 2],
  gate: [5, 4.6, 1.4],
  'shard-a': [7, 5, 6],
  'shard-b': [4, 6, 4.4],
  'shard-c': [10, 6, 8],
} satisfies Record<string, Vec3>;

export type PropName = keyof typeof PROPS;

export const propUrl = (name: PropName) => `/game/props/trial/${name}.glb`;

export const gridTexture = (tex: Tex) => `/game/textures/grid/${tex}.png`;

/** Height of one stair step: under LAND_STEP_CLIMB, so it is walked up. */
export const STEP_RISE = 0.35;
export const STEP_RUN = 0.6;

/** How far down the training maps' void goes. */
export const VOID_DEPTH = 16;

const LAYERS: EditorLayer[] = [
  { id: 'trn_floor', name: 'Floor', visible: true, locked: false, order: 0 },
  { id: 'trn_props', name: 'Props', visible: true, locked: false, order: 1 },
  { id: 'trn_spawns', name: 'Spawns & Logic', visible: true, locked: false, order: 2 },
];

export function createKit() {
  const entities: EditorEntity[] = [];
  const areas: MapArea[] = [];
  let n = 0;

  const add = (
    name: string,
    kind: EditorEntity['kind'],
    position: Vec3,
    extra: Partial<EditorEntity> = {}
  ): EditorEntity => {
    n += 1;
    const entity: EditorEntity = {
      id: `trn_${n}`,
      name,
      kind,
      layerId: 'trn_spawns',
      position,
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      animation: defaultAnimation(),
      ...extra,
    };
    entities.push(entity);
    return entity;
  };

  /** A textured Hammer solid of exactly `size` metres. */
  const box = (name: string, pos: Vec3, size: Vec3, tex: Tex, extra: Partial<EditorEntity> = {}) =>
    add(name, 'prop', pos, {
      layerId: 'trn_props',
      model: HAMMER_SOLID_MODEL,
      primitive: 'box',
      collisionSize: [1, 1, 1],
      scale: size,
      color: '#ffffff',
      textureUrl: gridTexture(tex),
      textureWorldScale: 2,
      solid: true,
      ...extra,
    });

  /** A platform over the abyss: slab, lit side edges and a column sinking into the shadow. */
  const island = (name: string, cx: number, cz: number, w: number, d: number, tex: Tex, top = 0, accent = ACCENT, extra: Partial<EditorEntity> = {}) => {
    const slab = floor(name, cx, cz, w, d, tex, top, extra);
    for (const side of [-1, 1]) neon(`${name} edge`, [cx + side * (w / 2 + 0.03), top - 0.2, cz], [0.06, 0.1, d], accent);
    column(name, cx, cz, Math.min(3, w * 0.34), Math.min(3, d * 0.34), top - 0.5);
    return slab;
  };

  /** Scenery under a platform, from the bottom of the void up to `top`. */
  const column = (name: string, cx: number, cz: number, w: number, d: number, top: number) =>
    box(`${name} column`, [cx, -VOID_DEPTH, cz], [w, VOID_DEPTH + top, d], 'dark', { solid: false, collideMaterial: 'walkthrough' });

  /** A slab whose walkable top is at `top`. */
  const floor = (name: string, cx: number, cz: number, w: number, d: number, tex: Tex, top = 0, extra: Partial<EditorEntity> = {}) =>
    box(name, [cx, top - 0.5, cz], [w, 0.5, d], tex, { layerId: 'trn_floor', ...extra });

  /** Stairs rising along `dir` from (x, z), standing on `base`. Returns the top height.
   *
   * Each tread is a thin slab: the movement code only steps onto blocks no thicker than
   * LAND_STEP_CLIMB, so stacked full-height blocks would stop a player at the second step.
   * The fill under a tread is scenery only.
   */
  const stairs = (name: string, x: number, z: number, dir: '+x' | '-x' | '+z' | '-z', width: number, steps: number, tex: Tex, base = 0) => {
    const sign = dir[0] === '+' ? 1 : -1;
    const alongX = dir[1] === 'x';
    for (let i = 0; i < steps; i += 1) {
      const offset = sign * (i * STEP_RUN + STEP_RUN / 2);
      const px = alongX ? x + offset : x;
      const pz = alongX ? z : z + offset;
      const w = alongX ? STEP_RUN : width;
      const d = alongX ? width : STEP_RUN;
      box(`${name} step ${i + 1}`, [px, base + i * STEP_RISE, pz], [w, STEP_RISE, d], tex);
      if (i > 0) {
        box(`${name} fill ${i + 1}`, [px, base, pz], [w, i * STEP_RISE, d], tex, { solid: false, collideMaterial: 'walkthrough' });
      }
    }
    return base + steps * STEP_RISE;
  };

  /** A glowing strip: no collision, only light and direction. */
  const neon = (name: string, pos: Vec3, size: Vec3, color: string, yaw = 0) =>
    box(name, pos, size, 'white', {
      rotation: [0, yaw, 0],
      textureUrl: undefined,
      textureWorldScale: undefined,
      color,
      solid: false,
      collideMaterial: 'walkthrough',
      glow: { enabled: true, color, intensity: 0.6, bloom: 0.12 },
    });

  const lamp = (pos: Vec3, color: string, intensity = 1.6, distance = 18) =>
    add('Lamp', 'light', pos, { color, light: { type: 'point', color, intensity, distance } });

  const reactive = (name: string, kind: ReactiveKind, pos: Vec3, size: Vec3, tex: Tex, over: Partial<ReactiveConfig> = {}, yaw = 0) => {
    // Crates and fuel drums are models; only glass and the like are plain blocks.
    const model: PropName | null = kind === 'breakable' ? 'crate' : kind === 'explosive' ? 'drum' : null;
    if (model) {
      return prop(model, pos, yaw, size, {
        name,
        reactive: ensureReactive({ enabled: true, kind, respawnMs: 8000, ...over }),
      });
    }
    return box(name, pos, size, tex, {
      rotation: [0, yaw, 0],
      reactive: ensureReactive({ enabled: true, kind, respawnMs: 8000, ...over }),
      ...(kind === 'glass' ? { opacity: 0.35, color: '#8fd3ee' } : {}),
      ...(kind === 'jelly' ? { opacity: 0.7, color: '#8fd3ee' } : {}),
    });
  };

  /** A modelled piece, stretched to `size` metres when one is given. */
  const prop = (name: PropName, pos: Vec3, yaw = 0, size?: Vec3, extra: Partial<EditorEntity> = {}) => {
    const native = PROPS[name];
    return add(name.replace(/-/g, ' '), 'prop', pos, {
      layerId: 'trn_props',
      model: `map-prop-${name}`,
      customModelUrl: propUrl(name),
      collisionSize: [...native] as Vec3,
      scale: size ? [size[0] / native[0], size[1] / native[1], size[2] / native[2]] : [1, 1, 1],
      rotation: [0, yaw, 0],
      solid: true,
      ...extra,
    });
  };

  /** A raised landing: solid slab with a breathing light under it. */
  const perch = (name: string, cx: number, cz: number, w: number, d: number, top: number, color = ACCENT) => {
    floor(name, cx, cz, w, d, 'white', top);
    // Steel beams underneath, so a landing reads as built rather than floating.
    for (const side of [-1, 1]) box(`${name} beam`, [cx + side * (w / 2 - 0.3), top - 0.8, cz], [0.3, 0.3, d], 'dark');
    for (const side of [-1, 1]) neon(`${name} edge`, [cx + side * (w / 2 + 0.03), top - 0.2, cz], [0.06, 0.1, d], color);
  };

  /** Names a place, shown on the minimap: centre and size in metres. */
  const area = (name: string, x: number, z: number, width: number, depth: number) => void areas.push({ name, x, z, width, depth });

  return { entities, areas, area, add, perch, prop, box, floor, island, column, stairs, neon, lamp, reactive };
}

export type Kit = ReturnType<typeof createKit>;

export function finishTrainingMap(
  name: string,
  mode: KilrunMode,
  kit: Kit,
  environment: Partial<MapEnvironment>,
  modeSettings: MapDocument['modeSettings']
): MapDocument {
  const doc = createEmptyMap(name, mode);
  doc.layers = LAYERS.map((l) => ({ ...l }));
  trialStyle(kit.entities);
  doc.entities = kit.entities;
  if (kit.areas.length) doc.areas = kit.areas;
  const env = { ...ensureEnvironment(doc), floor: 'void' as const, gridVisible: false, ...environment };
  // Void maps take these over the plain sky / fog fields; the engine default is a dense green.
  doc.environment = {
    ...env,
    // The abyss takes its own dark tint, so a bright sky still has a black drop under it.
    voidColor: env.voidColor && env.voidColor !== DEFAULT_ENVIRONMENT.voidColor ? env.voidColor : env.skyColor,
    voidFogColor: env.fogColor,
    voidFogDensity: env.fogDensity,
    voidFloorColor: env.fogColor,
    voidFloorOpacity: 0,
    voidShadowIntensity: 0,
    voidDepth: VOID_DEPTH,
  };
  doc.modeSettings = { ...doc.modeSettings, ...modeSettings };
  return doc;
}
