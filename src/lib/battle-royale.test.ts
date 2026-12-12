import { describe, expect, it } from 'vitest';
import { computeBattleRoyaleKpDelta } from '@/lib/kp';
import { hasRankedQueue, queueRoomName, resolveModeBase, listKilrunModes } from '@/lib/game-modes';
import {
  createEmptyMap,
  entityKindsForMode,
  ensureBattleRoyaleSettings,
  getMapGameMode,
  shopItemsForMode,
} from '@/components/game/editor/map-document';
import { validateMapForPublish } from '@/components/game/editor/map-validate';
import { mapDocTeamSpawns } from '@/components/game/editor/prefab-storage';

describe('battle royale mode', () => {
  it('runs on the competitive sim and shares its weapon pool', () => {
    expect(resolveModeBase('battleroyale')).toBe('competitive');
    expect(listKilrunModes()).toContain('battleroyale');
    const doc = createEmptyMap('BR', 'battleroyale');
    const comp = createEmptyMap('C', 'competitive');
    expect(shopItemsForMode(doc, 'battleroyale').map((i) => i.id)).toEqual(
      shopItemsForMode(comp, 'competitive').map((i) => i.id)
    );
  });

  it('queues: ranked room names', () => {
    expect(hasRankedQueue('battleroyale')).toBe(true);
    expect(queueRoomName('battleroyale', true)).toBe('battleroyale_ranked');
    expect(queueRoomName('battleroyale', false)).toBe('battleroyale');
    expect(queueRoomName('deathrun', true)).toBe('deathrun');
  });

  it('new BR map has 2 spawns for each of three teams and is publishable', () => {
    const doc = createEmptyMap('BR', 'battleroyale');
    expect(getMapGameMode(doc)).toBe('battleroyale');
    const t = mapDocTeamSpawns(doc);
    expect([t.teamA.length, t.teamB.length, t.teamC.length]).toEqual([2, 2, 2]);
    expect(entityKindsForMode('battleroyale')).toContain('spawn_team_c');
    expect(ensureBattleRoyaleSettings(doc).zonePhases.length).toBeGreaterThan(2);
    expect(validateMapForPublish(doc).filter((i) => i.level === 'error')).toEqual([]);
  });

  it('missing a team blocks publish', () => {
    const doc = createEmptyMap('BR', 'battleroyale');
    doc.entities = doc.entities.filter((e) => e.kind !== 'spawn_team_c');
    expect(validateMapForPublish(doc).some((i) => i.level === 'error' && /Team C/.test(i.message))).toBe(true);
  });

  it('placement drives KP: 1st gains, 3rd loses, 2nd in between', () => {
    const d = (placement: number) => computeBattleRoyaleKpDelta({ playerKp: 1000, opponentAvgKp: 1000, placement });
    expect(d(1)).toBeGreaterThan(0);
    expect(d(3)).toBeLessThan(0);
    expect(d(2)).toBeLessThanOrEqual(d(1));
    expect(d(2)).toBeGreaterThanOrEqual(d(3));
  });
});
