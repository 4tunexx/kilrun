import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs helper shared with the CLI generator
import { measureGlbBounds } from '../../../../scripts/measure-glb-bounds.mjs';
import {
  PROTOTYPE_MODELS,
  healLegacyCatalogFootprints,
  modelFootprint,
  resolveCatalogFootprint,
} from './prototype-catalog';
import { LEGACY_MODEL_FOOTPRINTS } from './prototype-footprints.generated';
import { mapDocToSimPlatforms } from './prefab-storage';
import { createEmptyMap, type EditorEntity } from './map-document';

const GLB_DIR = path.resolve(__dirname, '../../../../public/game/prototype/glb');

function prop(over: Partial<EditorEntity>): EditorEntity {
  return {
    id: 'e1',
    name: 'Prop',
    kind: 'prop',
    layerId: 'layer_floor',
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    ...over,
  } as EditorEntity;
}
function padsFor(ents: EditorEntity[]) {
  const doc = createEmptyMap('t');
  doc.entities = ents;
  return mapDocToSimPlatforms(doc);
}

describe('prototype footprints match the real GLB files', () => {
  it('every catalog model has an exact footprint (no 2x2x2 fallback)', () => {
    for (const m of PROTOTYPE_MODELS) expect(modelFootprint(m), m).not.toBeNull();
  });

  it('each footprint equals the measured GLB AABB', () => {
    for (const m of PROTOTYPE_MODELS) {
      const glb = path.join(GLB_DIR, `${m}.glb`);
      if (!fs.existsSync(glb)) continue;
      const real = measureGlbBounds(fs.readFileSync(glb)).size as number[];
      const fp = modelFootprint(m)!;
      for (let i = 0; i < 3; i++) {
        expect(Math.abs(fp[i] - Math.max(0.001, real[i])), `${m}[${i}]`).toBeLessThan(0.002);
      }
    }
  });
});

describe('legacy footprint healing', () => {
  it('replaces a persisted old guess with the exact size, keeps real edits', () => {
    const legacy = LEGACY_MODEL_FOOTPRINTS['wall'];
    expect(resolveCatalogFootprint({ model: 'wall', collisionSize: legacy })).toEqual(
      modelFootprint('wall')
    );
    expect(resolveCatalogFootprint({ model: 'wall', collisionSize: [3, 3, 3] })).toEqual([3, 3, 3]);
    expect(resolveCatalogFootprint({ model: 'wall' })).toEqual(modelFootprint('wall'));
    expect(resolveCatalogFootprint({ model: 'my-custom-glb' })).toBeNull();
  });

  it('healLegacyCatalogFootprints returns the same array when nothing is stale', () => {
    const ents = [{ model: 'crate', collisionSize: [0.5, 0.5, 0.5] as [number, number, number] }];
    expect(healLegacyCatalogFootprints(ents)).toBe(ents);
    const stale = [{ model: 'crate', collisionSize: LEGACY_MODEL_FOOTPRINTS['crate'] }];
    expect(healLegacyCatalogFootprints(stale)[0].collisionSize).toEqual([0.5, 0.5, 0.5]);
  });
});

describe('collision matches what is rendered', () => {
  it('a flat floor-square has its stand surface ON the plane, not 12 cm above', () => {
    const [pad] = padsFor([
      prop({ model: 'floor-square', scale: [2, 1, 2], position: [0, 3, 0], collisionSize: undefined }),
    ]);
    expect(pad.z).toBeCloseTo(3, 2); // plane at y=3
    expect(pad.z - 3).toBeLessThan(0.01);
    expect(pad.width).toBeCloseTo(2, 5); // 1 x scale 2 (NOT the old 2 x 2 = 4)
    expect(pad.depth).toBeCloseTo(2, 5);
  });

  it('a stale persisted legacy size is healed at pad build time', () => {
    const [pad] = padsFor([
      prop({
        model: 'floor-square',
        scale: [1, 1, 1],
        collisionSize: LEGACY_MODEL_FOOTPRINTS['floor-square'],
      }),
    ]);
    expect(pad.width).toBeCloseTo(1, 5);
    expect(pad.depth).toBeCloseTo(1, 5);
  });

  it('a wall is thin on X and long on Z like the mesh (no 90° rotated box)', () => {
    const pads = padsFor([prop({ model: 'wall', collideMaterial: 'solid' })]);
    const pad = pads[0];
    // sim depth = three X (thin 0.2 + seam skin), sim width = three Z (long 1).
    expect(pad.depth).toBeLessThan(0.4);
    expect(pad.width).toBeGreaterThan(0.95);
  });

  it('a tilted catalog prop fits its slope to the bottom-planted mesh', () => {
    const rot = 25;
    const pads = padsFor([
      prop({
        model: 'floor-thick',
        scale: [1, 1, 1],
        position: [0, 2, 0],
        rotation: [rot, 0, 0],
        collideMaterial: 'solid',
      }),
    ]);
    const slope = pads.find((p) => p.topOnly && ((p.slopeGradX ?? 0) !== 0 || (p.slopeGradY ?? 0) !== 0));
    expect(slope).toBeTruthy();
    // top-face centre of a bottom-pivot slab 0.2 tall tilted about its base
    const expectedTop = 2 + 0.2 * Math.cos((rot * Math.PI) / 180);
    expect(slope!.z).toBeCloseTo(expectedTop, 2);
  });
});
