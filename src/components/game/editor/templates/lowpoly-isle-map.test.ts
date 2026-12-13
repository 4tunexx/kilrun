import { describe, expect, it } from 'vitest';
import { createLowpolyIsleMap } from './lowpoly-isle-map';
import { mapDocToSimPlatforms, mapDocTeamSpawns } from '../prefab-storage';
import { validateMapForPublish } from '../map-validate';

describe('Lowpoly Isle map', () => {
  const doc = createLowpolyIsleMap();
  it('is a competitive map with both teams spawning on solid ground', () => {
    expect(doc.gameMode).toBe('competitive');
    const t = mapDocTeamSpawns(doc);
    expect(t.teamA.length).toBeGreaterThan(0);
    expect(t.teamB.length).toBeGreaterThan(0);
    expect(mapDocToSimPlatforms(doc).length).toBeGreaterThan(10);
  });
  it('uses the Blender GLBs as walk-through scenery only', () => {
    const decor = doc.entities.filter((e) => e.customModelUrl?.startsWith('/game/lowpoly/'));
    expect(decor.length).toBeGreaterThan(30);
    expect(decor.every((e) => !e.solid)).toBe(true);
  });
  it('reuses the project prototype models as solid cover', () => {
    const protos = doc.entities.filter((e) => e.model === 'crate' || e.model === 'column');
    expect(protos.length).toBeGreaterThanOrEqual(16);
    expect(protos.every((e) => e.solid)).toBe(true);
  });
  it('passes the publish validator', () => {
    expect(validateMapForPublish(doc).filter((i) => i.level === 'error')).toEqual([]);
  });
});
