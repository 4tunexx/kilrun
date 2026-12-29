import { describe, expect, it } from 'vitest';
import { payloadOf } from './map-payload-core';
import { prepareDocForPlayTest } from '@/components/game/editor/prefab-storage';
import { builtInMap } from './built-in-maps';

const payload = (mode: string) => {
  const doc = prepareDocForPlayTest(builtInMap(mode)!.document).doc;
  return payloadOf(doc, doc.pluginRuntime)!.payload;
};

describe('built-in maps', () => {
  it.each(['deathrun', 'competitive', 'battleroyale'])('%s: a real map, the same on every build', (mode) => {
    const map = payload(mode);
    expect(map.platforms.length).toBeGreaterThan(20);
    expect(payload(mode)).toEqual(map);
  });

  it('has a start for every team', () => {
    for (const mode of ['competitive', 'battleroyale']) {
      const map = payload(mode);
      expect(map.teamASpawns.length, mode).toBeGreaterThan(0);
      expect(map.teamBSpawns.length, mode).toBeGreaterThan(0);
    }
    expect(payload('battleroyale').teamCSpawns.length).toBeGreaterThan(0);
  });

  it('leaves Horde and plugin modes to their own maps', () => {
    expect(builtInMap('horde')).toBeNull();
    expect(builtInMap('gauntlet')).toBeNull();
  });
});
