import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mapDocToSimPlatforms, mapDocToSimTeleports } from '../prefab-storage';
import { toPadLocal } from '@shared/sim-core';
import { checkMapLayout } from '../map-layout';
import { validateMapForPublish } from '../map-validate';
import { areaAt } from '../../ui/minimap-data';
import { TRAINING_MAPS } from './training-maps';

// The four training maps each have a sky of their own; maps added after them may share one.
const TRAINING = TRAINING_MAPS.filter((t) => t.command.startsWith('tpl-train-'));

describe.each(TRAINING_MAPS)('$label', ({ create }) => {
  const doc = create();

  it('publishes without errors or warnings', () => {
    expect(validateMapForPublish(doc).map((i) => i.message)).toEqual([]);
  });

  it('is laid out cleanly: nothing floats, overlaps or blocks a spawn', () => {
    expect(checkMapLayout(doc).map((i) => i.message)).toEqual([]);
  });

  it('has a floor under every spawn', () => {
    const pads = mapDocToSimPlatforms(doc);
    const spawns = doc.entities.filter((e) => e.kind === 'start' || e.kind.startsWith('spawn_'));
    expect(spawns.length).toBeGreaterThan(0);
    for (const s of spawns) {
      const [x, y, z] = s.position;
      // Sim space: x = editor z, y = editor x, z = editor y.
      const under = pads.some((p) => {
        const { lx, ly } = toPadLocal(z, x, p.x, p.y, p.rotYaw ?? 0);
        return Math.abs(lx) <= p.width / 2 && Math.abs(ly) <= p.depth / 2 && Math.abs(p.z - y) < 0.6;
      });
      expect(under, s.name).toBe(true);
    }
  });

  it('uses textures that exist and ids that are unique', () => {
    for (const e of doc.entities) if (e.textureUrl) expect(existsSync(`public${e.textureUrl}`), e.textureUrl).toBe(true);
    expect(new Set(doc.entities.map((e) => e.id)).size).toBe(doc.entities.length);
  });

  it('uses prop models that exist, at the size their collision claims', () => {
    // Single-mesh training props only: an imported whole map is many meshes.
    for (const e of doc.entities.filter((e) => e.model?.startsWith('map-prop-'))) {
      expect(existsSync(`public${e.customModelUrl}`), e.customModelUrl).toBe(true);
      const glb = readFileSync(`public${e.customModelUrl}`);
      const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
      const bounds = json.meshes[0].primitives.map((p: { attributes: { POSITION: number } }) => json.accessors[p.attributes.POSITION]);
      [0, 1, 2].forEach((axis) => {
        const size = Math.max(...bounds.map((b: { max: number[] }) => b.max[axis])) - Math.min(...bounds.map((b: { min: number[] }) => b.min[axis]));
        expect(size, `${e.customModelUrl} axis ${axis}`).toBeCloseTo(e.collisionSize![axis], 1);
      });
    }
  });

  it('has its own sky, from a file that exists', () => {
    const sky = doc.environment!.skyTextureUrl!;
    expect(existsSync(`public${sky}`), sky).toBe(true);
    expect(new Set(TRAINING.map((t) => t.create().environment!.skyTextureUrl)).size).toBe(TRAINING.length);
  });

  it('links every teleporter and button to something real', () => {
    const ids = new Set(doc.entities.map((e) => e.id));
    for (const e of doc.entities) for (const id of e.animation?.activatesEntityIds ?? []) expect(ids.has(id)).toBe(true);
    expect(mapDocToSimTeleports(doc).length).toBe(doc.entities.filter((e) => e.teleport?.enabled).length);
  });
});

describe('named areas', () => {
  it.each(TRAINING_MAPS.filter((m) => /train-(horde|comp|battle)|compound/.test(m.command)))('$label names every spawn’s surroundings', ({ create }) => {
    const doc = create();
    expect(doc.areas!.length).toBeGreaterThan(5);
    expect(new Set(doc.areas!.map((a) => a.name)).size).toBe(doc.areas!.length);
    for (const s of doc.entities.filter((e) => e.kind === 'start' || e.kind.startsWith('spawn_'))) {
      expect(areaAt(doc.areas, s.position[2], s.position[0]), s.name).not.toBeNull();
    }
  });
});
