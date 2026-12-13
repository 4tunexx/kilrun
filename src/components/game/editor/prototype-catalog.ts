/** Kenney-style prototype pack catalog (GLB under /game/prototype/glb). */

import { LEGACY_MODEL_FOOTPRINTS, PROTOTYPE_GLB_FOOTPRINTS } from './prototype-footprints.generated';

const BASE_PROTOTYPE_MODELS = [
  'floor-square',
  'floor-small-square',
  'floor-diagonal',
  'floor-small-diagonal',
  'floor-thick',
  'floor-thick-corner-diagonal',
  'floor-thick-corner-round',
  'floor-thick-corner-rounded',
  'wall',
  'wall-low',
  'wall-round',
  'wall-round-low',
  'wall-corner',
  'wall-corner-low',
  'wall-corner-rounded',
  'wall-corner-rounded-low',
  'wall-diagonal',
  'wall-diagonal-low',
  'wall-doorway',
  'wall-doorway-garage',
  'wall-doorway-round',
  'wall-doorway-sliding',
  'wall-doorway-wide',
  'wall-doorway-wide-sliding',
  'wall-window-small',
  'wall-window-medium',
  'wall-window-large',
  'wall-window-barred-small',
  'wall-window-barred-medium',
  'wall-window-barred-large',
  'wall-window-cutout-small',
  'wall-window-cutout-medium',
  'wall-window-cutout-large',
  'stairs',
  'stairs-narrow',
  'stairs-small',
  'stairs-small-narrow',
  'stairs-diagonal',
  'stairs-diagonal-narrow',
  'stairs-diagonal-small',
  'stairs-diagonal-small-narrow',
  'column',
  'column-low',
  'column-rounded',
  'column-rounded-low',
  'column-triangle',
  'column-triangle-low',
  'crate',
  'crate-color',
  'pipe',
  'pipe-section',
  'pipe-corner',
  'pipe-half',
  'pipe-half-section',
  'pipe-split',
  'button-floor-round',
  'button-floor-round-small',
  'button-floor-square',
  'button-floor-square-small',
  'lever-single',
  'lever-double',
  'coin',
  'flag',
  'ladder',
  'ladder-color',
  'ladder-top',
  'target-a-round',
  'target-a-square',
  'target-b-round',
  'target-b-square',
  'door-garage',
  'door-rotate',
  'door-sliding',
  'door-sliding-double',
  'door-sliding-double-round',
  'door-sliding-double-wide',
  'shape-cube',
  'shape-cube-half',
  'shape-cube-rounded',
  'shape-cylinder',
  'shape-cylinder-detailed',
  'shape-cylinder-half',
  'shape-cylinder-half-detailed',
  'shape-hexagon',
  'shape-hexagon-half',
  'shape-hollow-cylinder',
  'shape-hollow-cylinder-detailed',
  'shape-hollow-cylinder-half',
  'shape-hollow-cylinder-half-detailed',
  'shape-hollow-hexagon',
  'shape-hollow-hexagon-half',
  'shape-slope',
  'shape-triangular-prism',
  'shape-triangular-prism-low',
  'indicator-round-a',
  'indicator-round-b',
  'indicator-round-c',
  'indicator-special-arrow',
  'indicator-special-cross',
  'indicator-special-area',
  'indicator-doorway',
  'figurine',
  'figurine-large',
  'figurine-cube',
  'figurine-cube-detailed',
  'weapon-sword',
  'weapon-shield',
] as const;

/** Synty POLYGON Starter pieces converted by scripts/blender/synty_to_catalog.py (GLB + preview in public/game/prototype). */
export const SYNTY_MODELS = [
  "synty-bean-cop",
  "synty-bean-cowboy",
  "synty-bean-female",
  "synty-bean-town-female",
  "synty-bld-door",
  "synty-generic-cloudring",
  "synty-generic-ground",
  "synty-generic-ground-02",
  "synty-generic-ground-03",
  "synty-generic-ground-04",
  "synty-generic-ground-flat",
  "synty-generic-mountains-grass-02",
  "synty-generic-mountains-soft",
  "synty-generic-small-rocks",
  "synty-generic-small-rocks-02",
  "synty-generic-small-rocks-03",
  "synty-generic-small-rocks-04",
  "synty-generic-small-rocks-05",
  "synty-generic-treedead",
  "synty-generic-treestump",
  "synty-generic-tree",
  "synty-generic-tree-02",
  "synty-generic-tree-03",
  "synty-generic-tree-04",
  "synty-polygonapocalypse-bld-house",
  "synty-polygoncity-veh-car-small",
  "synty-polygonprototype-buildings-block-1x1",
  "synty-polygonprototype-buildings-column-2x3",
  "synty-polygonprototype-buildings-doorframe",
  "synty-polygonprototype-buildings-floor-1x1",
  "synty-polygonprototype-buildings-floor-5x5",
  "synty-polygonprototype-buildings-ramp-25-1x1",
  "synty-polygonprototype-buildings-ramp-45-1x1",
  "synty-polygonprototype-buildings-stairs-1x1",
  "synty-polygonprototype-buildings-stairs-1x3",
  "synty-polygonprototype-buildings-walldoor-2x3",
  "synty-polygonprototype-buildings-wallwindow-2x3",
  "synty-polygonprototype-icon-arrow-small",
  "synty-polygonprototype-icon-coin",
  "synty-polygonprototype-icon-letter-question",
  "synty-polygonprototype-primitive-cone",
  "synty-polygonprototype-primitive-cylander",
  "synty-polygonprototype-primitive-sphere",
  "synty-polygonprototype-primitive-tube",
  "synty-polygonprototype-prop-cone",
  "synty-polygonprototype-prop-crate-03",
  "synty-polygonprototype-prop-ladder-1x2",
  "synty-polygonprototype-prop-sword",
  "synty-polygonprototype-prop-target-03",
  "synty-prop-plane-ring",
  "synty-simplesky-dome",
  "synty-veh-plane-stunt",
  "synty-wep-shield-04",
  "synty-wep-waterpistol",
  "synty-wep-watergun",
  "synty-wep-watergun-02"
] as const;

export const PROTOTYPE_MODELS = [...BASE_PROTOTYPE_MODELS, ...SYNTY_MODELS] as const;

export type PrototypeModelId = (typeof PROTOTYPE_MODELS)[number];

export function modelUrl(name: string): string {
  return `/game/prototype/glb/${name}.glb`;
}

export function previewUrl(name: string): string {
  return `/game/prototype/previews/${name}.png`;
}

export function textureUrl(variation: 'a' | 'b' | 'c' = 'a'): string {
  return `/game/prototype/textures/variation-${variation}.png`;
}

/**
 * Exact local-space AABB size [x, y, z] of a prototype GLB (see
 * prototype-footprints.generated.ts). Used when a live mesh hasn't been
 * measured yet, so collision always equals what is rendered.
 */
export const MODEL_FOOTPRINTS: Record<string, [number, number, number]> = PROTOTYPE_GLB_FOOTPRINTS;

export function modelFootprint(model?: string | null): [number, number, number] | null {
  if (!model) return null;
  return MODEL_FOOTPRINTS[model] ?? null;
}

/** Default door GLB when placing a Door entity without picking a brush model. */
export const DEFAULT_DOOR_MODEL = 'door-sliding';


type Size3 = [number, number, number];

function sameSize(a: readonly number[], b: readonly number[]): boolean {
  return a.length === 3 && b.length === 3 && a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
}

/**
 * Collision size to use for an entity: its stored `collisionSize`, UNLESS that
 * value is exactly one of the old hand-written guesses (LEGACY_MODEL_FOOTPRINTS)
 * for its catalog model — those were wrong (2x too big, walls rotated 90°) and
 * were persisted into saved maps at placement time. Such stale values are
 * replaced by the exact GLB bounds. Real measured / hand-edited sizes pass
 * through untouched.
 */
export function resolveCatalogFootprint(
  ent: { model?: string | null; collisionSize?: readonly number[] | null }
): Size3 | null {
  const stored = ent.collisionSize;
  const model = ent.model ?? '';
  const exact = model ? PROTOTYPE_GLB_FOOTPRINTS[model] : undefined;
  const legacy = model ? LEGACY_MODEL_FOOTPRINTS[model] : undefined;
  if (stored && stored.length === 3) {
    if (exact && legacy && sameSize(stored, legacy) && !sameSize(stored, exact)) {
      return [...exact] as Size3;
    }
    return [stored[0], stored[1], stored[2]];
  }
  return exact ? ([...exact] as Size3) : null;
}

/** Heal persisted legacy `collisionSize` guesses in-place-safe (returns same array if nothing changed). */
export function healLegacyCatalogFootprints<
  T extends { model?: string | null; collisionSize?: Size3 | null },
>(entities: T[]): T[] {
  let changed = false;
  const next = entities.map((e) => {
    if (!e.collisionSize || !e.model) return e;
    const resolved = resolveCatalogFootprint(e);
    if (resolved && !sameSize(resolved, e.collisionSize)) {
      changed = true;
      return { ...e, collisionSize: resolved };
    }
    return e;
  });
  return changed ? next : entities;
}
