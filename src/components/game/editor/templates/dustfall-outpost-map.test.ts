import { describe, expect, it } from 'vitest';
import { createDustfallOutpostMap } from './dustfall-outpost-map';
import { mapDocToSimPlatforms, mapDocTeamSpawns } from '../prefab-storage';
import { validateMapForPublish } from '../map-validate';
import fs from 'node:fs';
import path from 'node:path';

const doc = createDustfallOutpostMap();
describe('Dustfall Outpost map', () => {
  it('only references GLBs that exist in public/game/synty', () => {
    const urls = new Set(doc.entities.map((e) => e.customModelUrl).filter(Boolean) as string[]);
    expect(urls.size).toBeGreaterThan(10);
    for (const u of urls) expect(fs.existsSync(path.join(process.cwd(), 'public', u)), u).toBe(true);
  });
  it('solid pieces export real collision and teams spawn on the ground', () => {
    const pads = mapDocToSimPlatforms(doc);
    expect(pads.length).toBeGreaterThan(40);
    const t = mapDocTeamSpawns(doc);
    expect(t.teamA.length).toBe(4);
    expect(t.teamB.length).toBe(4);
    expect(doc.entities.filter((e) => e.kind === 'spawn_team_a').length).toBe(4);
    expect(doc.entities.filter((e) => e.kind === 'spawn_team_b').length).toBe(4);
    expect(doc.modeSettings?.competitive?.maxPlayersPerTeam).toBe(4);
    for (const s of [...t.teamA, ...t.teamB]) {
      expect(pads.some((p) => Math.abs(s.x - p.x) <= p.width / 2 && Math.abs(s.y - p.y) <= p.depth / 2 && Math.abs(s.z - p.z) < 0.6), JSON.stringify(s)).toBe(true);
    }
  });
  it('scenery is walk-through and the map validates', () => {
    expect(doc.entities.filter((e) => /Tree|Mountain|Rocks/.test(e.customModelUrl ?? '')).every((e) => !e.solid)).toBe(true);
    expect(validateMapForPublish(doc).filter((i) => i.level === 'error')).toEqual([]);
  });
});
