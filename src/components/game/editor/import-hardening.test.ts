import { describe, expect, it } from 'vitest';
import { importJson } from './map-storage';
import { createEmptyMap } from './map-document';
import { validateMapForPublish } from './map-validate';
import { mapDocToSimPlatforms } from './prefab-storage';

const bad = (entities: unknown[]) =>
  JSON.stringify({ ...createEmptyMap('x', 'horde'), entities });

describe('importing hostile or old map files', () => {
  it('survives entities with missing or broken fields', () => {
    const doc = importJson(
      bad([
        null,
        7,
        { id: 'a', kind: 'prop' },
        { id: 'b', kind: 'prop', position: ['x', null, 3], scale: [0, 0, 0], rotation: 'no' },
        { id: 'c', kind: 'nonsense', position: [1, 2, 3] },
        { id: 'd', kind: 'spawn_monster', position: [0, 0, 0], monsterSpawn: { count: -5, level: 'hi' } },
      ])
    );
    for (const e of doc.entities) {
      expect(e.position.every(Number.isFinite)).toBe(true);
      expect(e.scale.every((n) => Number.isFinite(n) && n !== 0)).toBe(true);
      expect(e.rotation.every(Number.isFinite)).toBe(true);
    }
    expect(() => validateMapForPublish(doc)).not.toThrow();
    expect(() => mapDocToSimPlatforms(doc)).not.toThrow();
  });

  it('gives duplicate ids their own id', () => {
    const doc = importJson(bad([{ id: 'same', kind: 'prop', position: [0, 0, 0] }, { id: 'same', kind: 'prop', position: [1, 0, 0] }]));
    expect(new Set(doc.entities.map((e) => e.id)).size).toBe(doc.entities.length);
  });
});
