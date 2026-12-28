import { describe, expect, it } from 'vitest';
import { SOUND_EVENTS } from '@shared/sound-events';
import { comboTier, FIRST_BLOOD, streakTier } from './kill-streak-tiers';

describe('comboTier', () => {
  it('names fast kills in order and stays on the top one', () => {
    expect(comboTier(1)).toBeNull();
    expect([2, 3, 4, 5, 6, 7, 40].map((n) => comboTier(n)?.label)).toEqual([
      'Double Kill', 'Triple Kill', 'Multi Kill', 'Mega Kill', 'Monster Kill', 'Monster Kill', 'Monster Kill',
    ]);
  });
});

describe('streakTier', () => {
  it('only fires on milestones', () => {
    const fired = Array.from({ length: 26 }, (_, n) => [n, streakTier(n)?.label] as const).filter(([, l]) => l);
    expect(fired).toEqual([
      [5, 'On Fire'], [10, 'Unstoppable'], [15, 'Rampage'], [20, 'Rampage'], [25, 'Rampage'],
    ]);
  });
});

it('uses sounds the Sound Studio knows', () => {
  const known = new Set(SOUND_EVENTS.map((e) => e.key));
  for (const t of [FIRST_BLOOD, ...[2, 3, 4, 5, 6].map((n) => comboTier(n)!), ...[5, 10, 15].map((n) => streakTier(n)!)]) {
    expect(known.has(t.sound), t.sound).toBe(true);
  }
});
