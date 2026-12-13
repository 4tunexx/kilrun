import { describe, expect, it } from 'vitest';
import { parseHuntSettings } from '@shared/deathrun-hunt';
import { createDeathrunHuntMap } from './deathrun-hunt-map';
import {
  mapDocPlayerSpawns,
  mapDocSpawnPoints,
  mapDocToSimButtons,
  mapDocToSimFinishes,
  mapDocToSimHazards,
  mapDocToSimPlatforms,
} from '../prefab-storage';
import { validateMapForPublish } from '../map-validate';

const doc = createDeathrunHuntMap();
const pads = mapDocToSimPlatforms(doc);

describe('Deathrun Hunt map', () => {
  it('has valid hunt settings and all anchors', () => {
    const s = parseHuntSettings((doc.modeSettings?.deathrun as { hunt?: unknown }).hunt);
    expect(s).not.toBeNull();
    expect(s!.timing.courseWindowMs).toBe(60_000);
    expect(s!.timing.pressWindowMs).toBe(30_000);
    expect(s!.timing.huntMs).toBe(60_000);
    expect(s!.timing.roundLimitMs).toBe(240_000);
    expect(s!.platformSpawns.length).toBeGreaterThanOrEqual(8);
    expect(s!.mazeSpawns.length).toBeGreaterThanOrEqual(8);
    expect(s!.glassSpawns.length).toBeGreaterThanOrEqual(8);
  });

  it('exports for 8 runners, a trapper, and the maze exit as the only Finish', () => {
    expect(mapDocPlayerSpawns(doc).length).toBe(8);
    expect(mapDocSpawnPoints(doc).trapper).toBeTruthy();
    const finishes = mapDocToSimFinishes(doc);
    expect(finishes.length).toBe(1);
    const hunt = parseHuntSettings((doc.modeSettings?.deathrun as { hunt?: unknown }).hunt)!;
    // The finish lives in the maze (beyond the platform), never on the hunt platform.
    expect(finishes[0]!.x).toBeGreaterThan(hunt.platform.x + hunt.platform.width / 2);
  });

  it('wires the hunt button to something (otherwise the exporter drops it) and trap buttons keep 3–10s cooldowns', () => {
    const hunt = parseHuntSettings((doc.modeSettings?.deathrun as { hunt?: unknown }).hunt)!;
    const buttons = mapDocToSimButtons(doc);
    expect(buttons.find((b) => b.id === hunt.buttonId)).toBeTruthy();
    const trapButtons = buttons.filter((b) => b.id !== hunt.buttonId);
    expect(trapButtons.length).toBeGreaterThanOrEqual(5);
    for (const b of trapButtons) {
      expect(b.cooldownMs).toBeGreaterThanOrEqual(3000);
      expect(b.cooldownMs).toBeLessThanOrEqual(10000);
    }
    // Distinct cooldowns by trap type.
    expect(new Set(trapButtons.map((b) => b.cooldownMs)).size).toBeGreaterThan(3);
    // Trapper buttons are in the pod (beside the course), not on the course.
    expect(trapButtons.every((b) => b.y < -8)).toBe(true);
  });

  it('has button-armed traps and spinners on the course', () => {
    const hz = mapDocToSimHazards(doc);
    expect(hz.filter((h) => h.buttonControlled).length).toBeGreaterThanOrEqual(5);
    expect(hz.filter((h) => h.alwaysActive).length).toBeGreaterThanOrEqual(3);
  });

  it('has a forward and a backward escalator in the pod (opposite conveyor directions)', () => {
    const pod = pads.filter((p) => p.kind === 'conveyor' && p.y < -8);
    expect(pod.length).toBe(2);
    const dirs = pod.map((p) => Math.sign(p.conveyorDirX ?? 0));
    expect(dirs.includes(1) && dirs.includes(-1)).toBe(true);
  });

  it('every hunt spawn stands on a surface', () => {
    const hunt = parseHuntSettings((doc.modeSettings?.deathrun as { hunt?: unknown }).hunt)!;
    const supported = (pt: { x: number; y: number; z: number }) =>
      pads.some(
        (p) =>
          Math.abs(pt.x - p.x) <= p.width / 2 + 0.01 &&
          Math.abs(pt.y - p.y) <= p.depth / 2 + 0.01 &&
          Math.abs(pt.z - p.z) <= 0.6
      );
    for (const group of [hunt.platformSpawns, hunt.mazeSpawns, hunt.glassSpawns, [hunt.trapperHuntSpawn, hunt.trapperMazeSpawn]]) {
      for (const pt of group) expect(supported(pt), JSON.stringify(pt)).toBe(true);
    }
  });

  it('passes the publish validator', () => {
    const errors = validateMapForPublish(doc).filter((i) => i.level === 'error');
    expect(errors).toEqual([]);
  });
});
