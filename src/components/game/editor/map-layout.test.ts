import { describe, expect, it } from 'vitest';
import { checkMapLayout } from './map-layout';
import { createKit, finishTrainingMap, type Vec3 } from './templates/training-kit';

function map(build: (kit: ReturnType<typeof createKit>) => void) {
  const kit = createKit();
  kit.floor('Ground', 0, 0, 40, 40, 'grey');
  build(kit);
  return checkMapLayout(finishTrainingMap('t', 'competitive', kit, {}, {}));
}
const wall = (kit: ReturnType<typeof createKit>, name: string, pos: Vec3, size: Vec3, yaw = 0) => kit.box(name, pos, size, 'white', { rotation: [0, yaw, 0] });

describe('checkMapLayout', () => {
  it('accepts walls that meet at a corner, stacks and a roof on posts', () => {
    expect(map((kit) => {
      wall(kit, 'A', [0, 0, 0], [8, 3, 0.4]);
      wall(kit, 'B', [3.8, 0, 3.8], [0.4, 3, 8]);
      kit.prop('crate', [-8, 0, 0]);
      kit.prop('crate', [-8, 1, 0]);
      for (const x of [8, 12]) wall(kit, 'Post', [x, 0, -8], [0.3, 3, 0.3]);
      wall(kit, 'Roof', [10, 3, -8], [5, 0.2, 3]);
    })).toEqual([]);
  });

  it('finds a wall that runs through another, at any angle', () => {
    for (const yaw of [0, 30]) {
      const found = map((kit) => {
        wall(kit, 'Yard wall', [0, 0, 0], [8, 3, 0.5], yaw);
        wall(kit, 'House wall', [0, 0, 0], [0.4, 3, 8], yaw);
      });
      expect(found.map((i) => i.kind), String(yaw)).toEqual(['crossing']);
      expect(found[0]!.ids).toHaveLength(2);
    }
  });

  it('finds a piece stuck inside another, and one hanging in the air', () => {
    expect(map((kit) => {
      wall(kit, 'Block', [0, 0, 0], [4, 3, 4]);
      kit.prop('crate', [1.2, 0, 0]);
    }).map((i) => i.kind)).toEqual(['inside']);
    expect(map((kit) => wall(kit, 'Slab', [0, 5, 0], [4, 0.5, 4])).map((i) => i.message)).toEqual(['Slab hangs in the air at 0, 0.']);
  });

  it('finds a blocked spawn, and rival spawns in plain sight', () => {
    const spawns = (kit: ReturnType<typeof createKit>) => {
      kit.add('A1', 'spawn_team_a', [0, 0, -15]);
      kit.add('B1', 'spawn_team_b', [0, 0, 15]);
    };
    expect(map(spawns).map((i) => i.kind)).toEqual(['sightline']);
    expect(map((kit) => { spawns(kit); wall(kit, 'Screen', [0, 0, 0], [6, 3, 0.5]); })).toEqual([]);
    expect(map((kit) => { spawns(kit); wall(kit, 'Box', [0, 0, -15], [2, 2, 2]); }).map((i) => i.kind)).toEqual(['spawn']);
  });
});
