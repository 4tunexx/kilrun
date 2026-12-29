import { describe, expect, it, vi } from 'vitest';
import { MapSource } from './map-source';

describe('MapSource', () => {
  it('ignores a player who sends their own map to a live match, early or late', () => {
    const maps = new MapSource(() => false);
    const cheat = vi.fn();
    maps.offer(false, cheat);
    expect(maps.answered(true)).toBe(true);
    maps.offer(false, cheat);
    expect(cheat).not.toHaveBeenCalled();
  });

  it('uses the player copy when the website has no map', () => {
    const maps = new MapSource(() => false);
    const early = vi.fn();
    const late = vi.fn();
    maps.offer(false, early);
    expect(maps.answered(false)).toBe(false);
    maps.offer(false, late);
    expect(early).toHaveBeenCalledOnce();
    expect(late).toHaveBeenCalledOnce();
  });

  it('lets staff and test rooms choose', () => {
    const use = vi.fn();
    const live = new MapSource(() => false);
    live.offer(true, use);
    expect(live.answered(true)).toBe(false);
    new MapSource(() => true).offer(false, use);
    expect(use).toHaveBeenCalledTimes(2);
  });
});
