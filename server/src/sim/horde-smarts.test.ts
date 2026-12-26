import { describe, expect, it } from 'vitest';
import { hordeSmarts, isAimedAt } from './horde-smarts';

describe('horde enemy smarts', () => {
  it('climbs with the wave and can be pinned', () => {
    expect([1, 3, 6, 9].map((w) => hordeSmarts(w).tier)).toEqual(['easy', 'normal', 'hard', 'elite']);
    expect(hordeSmarts(1, 'elite').tier).toBe('elite');
  });

  it('knows when it is being aimed at', () => {
    expect(isAimedAt({ x: 0, y: 0 }, 0, { x: 8, y: 0 })).toBe(true);
    expect(isAimedAt({ x: 0, y: 0 }, Math.PI / 2, { x: 8, y: 0 })).toBe(false);
  });
});
