import { describe, expect, it } from 'vitest';
import { MOVE_PRESETS, restKey, sampleMove, upsertKey } from './weapon-move-keys';

describe('authored weapon moves', () => {
  const move = { ms: 1000, keys: [{ t: 0.5, pos: [0, 0.1, 0] as [number, number, number], rot: [0, 0, 90] as [number, number, number], arms: { rightHand: [20, 0, 0] as [number, number, number] } }] };

  it('starts and ends in the normal hold even without end keys', () => {
    for (const t of [0, 1]) {
      const s = sampleMove(move, t);
      expect(s.pos).toEqual([0, 0, 0]);
      expect(s.rot).toEqual([0, 0, 0]);
    }
  });

  it('reaches each key and blends between them', () => {
    expect(sampleMove(move, 0.5).rot[2]).toBe(90);
    expect(sampleMove(move, 0.25).rot[2]).toBeCloseTo(45);
    expect(sampleMove(move, 0.25).arms.rightHand?.[0]).toBeCloseTo(10);
  });

  it('replaces a key at the same time instead of stacking', () => {
    const next = upsertKey(move, restKey(0.505));
    expect(next.keys).toHaveLength(1);
    expect(upsertKey(move, restKey(0.8)).keys).toHaveLength(2);
  });

  it('has presets that finish where they started (whole turns allowed)', () => {
    for (const p of MOVE_PRESETS) {
      for (const angle of sampleMove(p.move, 1).rot) expect(Math.abs(angle % 360)).toBe(0);
    }
  });
});
