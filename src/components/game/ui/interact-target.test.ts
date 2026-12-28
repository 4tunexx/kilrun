import { describe, expect, it } from 'vitest';
import { createTrainingDeathrunMap } from '../editor/templates/training-maps';
import { interactSpots, lootSpots, nearestSpot } from './interact-target';

describe('interact target', () => {
  it('finds the buttons of a map', () => {
    const spots = interactSpots(createTrainingDeathrunMap());
    expect(spots.some((s) => s.label === 'Press button')).toBe(true);
    const b = spots[0]!;
    expect(nearestSpot({ x: b.x, y: b.y, z: b.z }, spots)?.id).toBe(b.id);
  });

  it('takes the closest in reach, never through a floor', () => {
    const loot = lootSpots([{ id: 'far', x: 1.2, y: 0, z: 0.6 }, { id: 'near', x: 0.4, y: 0, z: 0.6 }]);
    expect(nearestSpot({ x: 0, y: 0, z: 0 }, loot)?.id).toBe('near');
    expect(nearestSpot({ x: 0, y: 0, z: -3.15 }, loot)).toBeNull();
    expect(nearestSpot({ x: 5, y: 0, z: 0 }, loot)).toBeNull();
  });
});
