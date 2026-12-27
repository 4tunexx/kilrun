import { describe, expect, it } from 'vitest';
import { checkpoints, firstWaveOfLevel, levelOfWave, parsePlaceKey, placeKeyOf , levelLabel } from './horde-levels';

describe('horde levels', () => {
  it('counts five waves to a level', () => {
    expect([1, 5, 6, 10, 250].map((w) => levelOfWave(w))).toEqual([1, 1, 2, 2, 50]);
    expect(firstWaveOfLevel(6)).toBe(26);
  });

  it('changes place every five levels and darkens the last', () => {
    expect([1, 4, 5, 6, 10, 11, 50, 51].map(placeKeyOf)).toEqual([
      'prison', 'prison', 'prison:dark', 'construction', 'construction:dark', 'mall', 'lab:dark', 'prison',
    ]);
    expect(parsePlaceKey('prison:dark')).toEqual({ id: 'prison', dark: true });
  });

  it('opens a checkpoint only for a place reached', () => {
    expect(checkpoints(0)).toEqual([1]);
    expect(checkpoints(4)).toEqual([1]);
    expect(checkpoints(5)).toEqual([1, 6]);
    expect(checkpoints(11)).toEqual([1, 6, 11]);
    expect(checkpoints(999).at(-1)).toBe(46);
  });
});

describe('levelLabel', () => {
  it('counts waves inside each level', () => {
    expect(levelLabel(5)).toBe('Level 1 · Wave 5 of 5');
    expect(levelLabel(6)).toBe('Level 2 · Wave 1 of 5');
    expect(levelLabel(11)).toBe('Level 3 · Wave 1 of 5');
  });
});
