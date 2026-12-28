import { describe, expect, it } from 'vitest';
import { areaAround, cleanAreas } from './map-areas';
import { createKit, finishTrainingMap } from './templates/training-kit';

describe('map areas', () => {
  it('drops broken areas from imported files', () => {
    const good = { name: 'Mid', x: 0, z: 0, width: 4, depth: 4 };
    expect(cleanAreas([good, null, { name: 'x' }, { ...good, width: 0 }, { ...good, x: NaN }])).toEqual([good]);
    expect(cleanAreas('nope')).toEqual([]);
    expect(cleanAreas([{ ...good, name: 'a'.repeat(99) }])[0]!.name).toHaveLength(32);
  });

  it('fits round the selection, turned pieces too, or round the whole map', () => {
    const kit = createKit();
    kit.floor('Ground', 0, 0, 40, 30, 'grey');
    const wall = kit.box('Wall', [5, 0, 5], [8, 3, 2], 'white', { rotation: [0, 90, 0] });
    const doc = finishTrainingMap('t', 'horde', kit, {}, {});
    expect(areaAround(doc, [wall.id], 'A')).toEqual({ name: 'A', x: 5, z: 5, width: 2, depth: 8 });
    expect(areaAround(doc, [], 'All')).toMatchObject({ width: 40, depth: 30 });
  });
});
