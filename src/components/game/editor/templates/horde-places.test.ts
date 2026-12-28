import { describe, expect, it } from 'vitest';
import { HORDE_PLACES } from '@shared/horde-levels';
import { astarPadPath, buildPadNavGraph } from '../../../../../server/src/sim/horde-nav';
import { mapDocMonsterSpawns, mapDocPlayerSpawns, mapDocToSimPlatforms, prepareDocForPlayTest } from '../prefab-storage';
import { validateMapForPublish } from '../map-validate';
import { checkMapLayout } from '../map-layout';
import { createHordePlaceMap } from './horde-places';
import { createTrainingHordeMap } from './training-maps';

const MAPS = [
  ...HORDE_PLACES.map(({ id, name }) => ({ name, create: () => createHordePlaceMap(id) })),
  { name: 'Containment Lab', create: () => createTrainingHordeMap() },
];

describe.each(MAPS)('$name', ({ create }) => {
  const doc = create();

  it('publishes without errors or warnings', () => {
    expect(validateMapForPublish(doc).map((i) => i.message)).toEqual([]);
  });

  it('is laid out cleanly', () => {
    expect(checkMapLayout(doc).map((i) => i.message)).toEqual([]);
  });

  it('keeps spawns and floors for support clear of solid pieces', () => {
    const marks = doc.entities.filter((e) => ['start', 'spawn_monster', 'health_floor', 'revive_pad'].includes(e.kind));
    const solids = doc.entities.filter((e) => e.kind === 'prop' && e.solid);
    for (const mark of marks) {
      const inside = solids.filter((s) => {
        const [w, h, d] = s.collisionSize!.map((n, i) => n * s.scale[i]!) as [number, number, number];
        const quarter = Math.round(s.rotation[1] / 90) % 2 !== 0;
        const dx = Math.abs(mark.position[0] - s.position[0]);
        const dz = Math.abs(mark.position[2] - s.position[2]);
        return s.position[1] < 1.8 && s.position[1] + h > 0.2 && dx < (quarter ? d : w) / 2 + 0.4 && dz < (quarter ? w : d) / 2 + 0.4;
      });
      expect(inside.map((s) => s.name), mark.name).toEqual([]);
    }
  });

  it('lets every enemy walk to every survivor', () => {
    const prepared = prepareDocForPlayTest(doc).doc;
    const nav = buildPadNavGraph(mapDocToSimPlatforms(prepared));
    const enemies = mapDocMonsterSpawns(prepared);
    expect(enemies).toHaveLength(4);
    for (const from of enemies) {
      for (const to of mapDocPlayerSpawns(prepared)) {
        expect(astarPadPath(nav.walkable, from, to, nav.heightAt, nav.links).length, `${from.x},${from.y}`).toBeGreaterThan(1);
      }
    }
  });
});
