import { describe, expect, it } from 'vitest';
import { applyFieldText, batchTransform, sharedValue } from './batch-edit';
import { createEmptyMap, type EditorEntity } from './map-document';

const base = createEmptyMap('t', 'deathrun');
const make = (over: Partial<EditorEntity>): EditorEntity => ({
  ...structuredClone(base.entities[0]!),
  ...over,
});

describe('typed values', () => {
  it('sets or changes', () => {
    expect(applyFieldText(10, '4')).toBe(4);
    expect(applyFieldText(10, '-2')).toBe(-2);
    expect(applyFieldText(10, '+=2')).toBe(12);
    expect(applyFieldText(10, '-=2')).toBe(8);
    expect(applyFieldText(10, '*=1,5')).toBe(15);
    expect(applyFieldText(10, '/=4')).toBe(2.5);
    expect(applyFieldText(10, '/=0')).toBeNull();
    expect(applyFieldText(10, 'abc')).toBeNull();
  });
});

describe('batch transform', () => {
  const doc = {
    ...base,
    entities: [
      make({ id: 'a', position: [1, 0, 0] }),
      make({ id: 'b', position: [3, 0, 0] }),
      make({ id: 'c', position: [5, 0, 0], locked: true }),
    ],
  };
  const ids = new Set(['a', 'b', 'c']);

  it('moves each unlocked object from its own value', () => {
    const r = batchTransform(doc, ids, 'position', 0, '+=2');
    expect(r.changed).toBe(2);
    expect(r.doc.entities.map((e) => e.position[0])).toEqual([3, 5, 5]);
    expect(doc.entities[0]!.position[0]).toBe(1);
  });

  it('never scales to nothing', () => {
    expect(batchTransform(doc, ids, 'scale', 1, '0').changed).toBe(0);
  });

  it('reports a shared value only when all agree', () => {
    expect(sharedValue(doc.entities, 'position', 0)).toBeNull();
    expect(sharedValue(doc.entities, 'position', 1)).toBe(0);
  });
});
