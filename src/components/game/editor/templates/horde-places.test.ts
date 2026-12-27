import { describe, expect, it } from 'vitest';
import { HORDE_PLACES } from '@shared/horde-levels';
import { astarPadPath, buildPadNavGraph } from '../../../../../server/src/sim/horde-nav';
import { mapDocMonsterSpawns, mapDocPlayerSpawns, mapDocToSimPlatforms, prepareDocForPlayTest } from '../prefab-storage';
import { validateMapForPublish } from '../map-validate';
import { createHordePlaceMap } from './horde-places';

describe.each(HORDE_PLACES)('$name', ({ id }) => {
  const doc = createHordePlaceMap(id);

  it('publishes without errors or warnings', () => {
    expect(validateMapForPublish(doc).map((i) => i.message)).toEqual([]);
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
